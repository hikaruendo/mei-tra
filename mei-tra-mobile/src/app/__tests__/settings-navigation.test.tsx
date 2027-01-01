import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Linking, View as MockView } from 'react-native';

import ProfileScreen from '../profile';
import SettingsScreen from '../settings';
import ProfileSettingsScreen from '../settings/profile';
import PreferencesSettingsScreen from '../settings/preferences';
import LanguageSettingsScreen from '../settings/language';
import AccountSettingsScreen from '../settings/account';
import HelpSettingsScreen from '../settings/help';
import { SettingsCard, SettingsLinkRow } from '@/components/settings/SettingsScaffold';
import { Button } from '@/components/ui/Button';
import { GameLogNotice } from '@/components/settings/GameLogNotice';
import { t } from '@/i18n';

const mockPush = jest.fn();
const mockUpdate = jest.fn().mockResolvedValue({});
const mockRefresh = jest.fn().mockResolvedValue(undefined);
const mockSetLocale = jest.fn().mockResolvedValue(undefined);
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
}));
let mockUser: Record<string, unknown> | null;
jest.mock('expo-router', () => ({
  Redirect: () => null,
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
  useFocusEffect: () => undefined,
}));
jest.mock('expo-image-picker', () => ({}));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, loading: false, getAccessToken: async () => 'token', refreshProfile: mockRefresh }),
}));
jest.mock('@/context/GameContext', () => ({ useGame: () => ({ connectionStatus: 'connected' }) }));
jest.mock('@/context/LocaleContext', () => ({
  useLocale: () => ({ preference: 'ja', setPreference: mockSetLocale }),
}));
const mockSetTheme = jest.fn();
jest.mock('@/context/AppearanceContext', () => ({ useSetTheme: () => mockSetTheme }));
const mockSetBgm = jest.fn();
jest.mock('@/context/BgmContext', () => ({ useBgmSetting: () => ({ enabled: true, setEnabled: mockSetBgm }) }));
jest.mock('@/hooks/usePublicPlayerProfile', () => ({
  usePublicPlayerProfile: () => ({ profile: null, loading: false, error: null }),
}));
jest.mock('@/lib/profile-api', () => ({ updateProfile: (...args: unknown[]) => mockUpdate(...args) }));
jest.mock('@/components/titles/PlayerTitlesCard', () => ({ PlayerTitlesCard: () => null }));
jest.mock('@/components/support/SupportAdminLink', () => ({ SupportAdminLink: () => null }));
jest.mock('@/lib/config', () => ({ config: { supportUrl: 'https://support.example' } }));
jest.mock('@/components/settings/SettingsScaffold', () => ({
  SettingsScaffold: ({ children }: React.PropsWithChildren) => children,
  SettingsCard: ({ children }: React.PropsWithChildren) => children,
  SettingsLinkRow: () => null,
}));
jest.mock('@/components/settings/FontSizeSettings', () => ({ FontSizeSettings: () => <MockView testID="font-settings" /> }));
jest.mock('@/components/settings/CardDesignSettings', () => ({ CardDesignSettings: () => <MockView testID="card-settings" /> }));
jest.mock('@/components/settings/HandSortSettings', () => ({ HandSortSettings: () => <MockView testID="hand-settings" /> }));
jest.mock('@/components/settings/GameLogLearningSettings', () => ({ GameLogLearningSettings: () => <MockView testID="learning-settings" /> }));

type Node = { type: unknown; findAllByType: (type: unknown) => Node[]; props: {
  title: string;
  children: unknown;
  label: string;
  onPress: () => void;
  accessibilityState: { checked: boolean };
} };
let renderer: {
  root: {
    findAllByType: (type: unknown) => Node[];
    findAllByProps: (props: Record<string, unknown>) => Node[];
  };
  toJSON: () => unknown;
  unmount: () => void;
};
beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { id: 'viewer', email: 'viewer@example.com', profile: { displayName: 'Player', sound: true, startPlayerAnimation: true } };
});
afterEach(async () => { await act(async () => renderer?.unmount()); });
const render = async (element: React.ReactElement) => {
  await act(async () => { renderer = TestRenderer.create(element) as unknown as typeof renderer; });
};

it('keeps the profile, its editing and the records on one screen apart from the settings', async () => {
  await render(<SettingsScreen />);
  const cards = renderer.root.findAllByType(SettingsCard);
  const settings = cards.find((node) => node.props.title === t('settings.settingsAndSupport'))!;
  const settingsLinks = settings.findAllByType(SettingsLinkRow);
  expect(settingsLinks.map((node) => node.props.label)).toEqual([
    t('settings.preferences'), t('settings.legal'), t('settings.accountManagement'),
  ]);
  expect(cards.some((node) => node.props.title === t('settings.cumulativeTitle'))).toBe(false);
  const routes = ['/settings/preferences', '/settings/help', '/settings/account'];
  for (const [index, link] of settingsLinks.entries()) {
    act(() => link.props.onPress());
    expect(mockPush).toHaveBeenLastCalledWith(routes[index]);
  }
  expect(settingsLinks.some((node) => node.props.label === t('settings.language'))).toBe(false);
  expect(renderer.root.findAllByType(Button).some((node) => node.props.children === t('settings.editProfile'))).toBe(false);

  await act(async () => renderer.unmount());
  await render(<ProfileScreen />);
  const recordLinks = renderer.root.findAllByType(SettingsLinkRow);
  expect(recordLinks.map((node) => node.props.label)).toEqual([t('settings.gameHistory')]);
  act(() => recordLinks[0].props.onPress());
  expect(mockPush).toHaveBeenLastCalledWith('/game-history');
  const edit = renderer.root.findAllByType(Button).find((node) => node.props.children === t('settings.editProfile'))!;
  act(() => edit.props.onPress());
  expect(mockPush).toHaveBeenLastCalledWith('/settings/profile');
});

it('opens the operating company from the terms and privacy screen', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('no browser')).mockResolvedValue(undefined);
  await render(<HelpSettingsScreen />);
  const rows = renderer.root.findAllByType(SettingsLinkRow);
  expect(rows.map((node) => node.props.label)).toEqual([
    t('settings.privacyPolicy'), t('settings.terms'), t('settings.company'),
  ]);
  const failure = { children: t('settings.linkOpenFailed', { label: t('settings.company') }) };
  await act(async () => rows[2].props.onPress());
  expect(openURL).toHaveBeenCalledWith('https://support.example');
  expect(renderer.root.findAllByProps(failure).length).toBeGreaterThan(0);
  await act(async () => rows[2].props.onPress());
  expect(renderer.root.findAllByProps(failure)).toHaveLength(0);
  openURL.mockRestore();
});

it('redirects the language route to the game settings', async () => {
  await render(<LanguageSettingsScreen />);
  expect(renderer.root.findAllByProps({ href: '/settings/preferences' }).length).toBeGreaterThan(0);
});

it('keeps game and data-sharing controls out of profile editing', async () => {
  await render(<ProfileSettingsScreen />);
  for (const testID of ['font-settings', 'card-settings', 'hand-settings', 'learning-settings']) {
    expect(renderer.root.findAllByProps({ testID })).toHaveLength(0);
  }
  expect(renderer.root.findAllByProps({ accessibilityLabel: t('settings.changeAvatar') }).length).toBeGreaterThan(0);
});

it('groups display and hand settings with the language', async () => {
  await render(<PreferencesSettingsScreen />);
  for (const testID of ['font-settings', 'card-settings', 'hand-settings']) {
    expect(renderer.root.findAllByProps({ testID }).length).toBeGreaterThan(0);
  }
  expect(renderer.root.findAllByProps({ accessibilityRole: 'radio' }).filter((node) => typeof node.type === 'string')).toHaveLength(3);
});

it('switches sound and effects on the options screen through the profile', async () => {
  await render(<SettingsScreen />);
  const switches = () => ['jankenToggle', 'soundEffects'].map((key) =>
    renderer.root.findAllByProps({ accessibilityLabel: t(`settings.${key}`) })
      .find((node) => typeof node.props.onPress === 'function')!);
  await act(async () => switches()[0].props.onPress());
  expect(mockUpdate).toHaveBeenLastCalledWith('viewer', 'token', { preferences: { startPlayerAnimation: false } });
  await act(async () => switches()[1].props.onPress());
  expect(mockUpdate).toHaveBeenLastCalledWith('viewer', 'token', { preferences: { sound: false } });
  expect(mockRefresh).toHaveBeenCalledTimes(2);
});

it('changes the appearance on this device without updating the profile', async () => {
  await render(<SettingsScreen />);
  const option = (testID: string) => renderer.root.findAllByProps({ testID })
    .find((node) => typeof node.props.onPress === 'function')!;
  expect(option('theme-dark').props.accessibilityState.checked).toBe(true);
  expect(option('theme-light').props.accessibilityState.checked).toBe(false);
  await act(async () => option('theme-light').props.onPress());
  expect(mockSetTheme).toHaveBeenCalledWith('light');
  expect(mockUpdate).not.toHaveBeenCalled();
});

it('changes language through the existing device preference without updating the profile', async () => {
  await render(<PreferencesSettingsScreen />);
  const options = renderer.root.findAllByProps({ accessibilityRole: 'radio' }).filter((node) => typeof node.type === 'string');
  expect(options).toHaveLength(3);
  expect(options.map((option) => option.props.accessibilityState.checked)).toEqual([false, true, false]);
  const actions = renderer.root.findAllByProps({ accessibilityRole: 'radio' })
    .filter((node) => typeof node.props.onPress === 'function');
  await act(async () => actions[actions.length - 1].props.onPress());
  expect(mockSetLocale).toHaveBeenCalledWith('en');
  expect(mockUpdate).not.toHaveBeenCalled();
});

it('keeps data sharing available in account settings', async () => {
  await render(<AccountSettingsScreen />);
  expect(renderer.root.findAllByProps({ testID: 'learning-settings' }).length).toBeGreaterThan(0);
});

it('links the game-log notice directly to the data-sharing controls', async () => {
  await render(<GameLogNotice />);
  const actions = renderer.root.findAllByProps({ accessibilityRole: 'link' })
    .filter((node) => typeof node.props.onPress === 'function');
  act(() => actions[0].props.onPress());
  expect(mockPush).toHaveBeenCalledWith('/settings/account');
});

it.each([ProfileSettingsScreen, PreferencesSettingsScreen, AccountSettingsScreen])(
  'does not expose settings controls when signed out', async (Screen) => {
    mockUser = null;
    await render(<Screen />);
    expect(renderer.toJSON()).toBeNull();
    expect(mockUpdate).not.toHaveBeenCalled();
  },
);

it('switches the music on the device, without touching the profile', async () => {
  await render(<SettingsScreen />);
  const music = renderer.root.findAllByProps({ accessibilityLabel: t('settings.bgm') })
    .find((node) => typeof node.props.onPress === 'function')!;
  await act(async () => music.props.onPress());
  expect(mockSetBgm).toHaveBeenLastCalledWith(false);
  expect(mockUpdate).not.toHaveBeenCalled();
});
