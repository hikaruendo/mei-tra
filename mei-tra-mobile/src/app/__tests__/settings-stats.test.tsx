import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import type { MobileUserProfile } from '@/types/auth';
import SettingsScreen from '../settings';
import { t } from '@/i18n';

let mockProfile: MobileUserProfile | null;
const mockRefresh = jest.fn().mockResolvedValue(undefined);
jest.mock('expo-router', () => ({
  Redirect: () => null,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useFocusEffect: (callback: () => void) => {
    const React = jest.requireActual('react');
    React.useEffect(callback, [callback]);
  },
}));
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'viewer', profile: mockProfile }, loading: false, refreshProfile: mockRefresh }) }));
jest.mock('@/context/GameContext', () => ({ useGame: () => ({ connectionStatus: 'connected', refreshRooms: jest.fn() }) }));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));
jest.mock('@/components/settings/SettingsScaffold', () => ({
  SettingsScaffold: ({ children }: React.PropsWithChildren) => children,
  SettingsCard: ({ children }: React.PropsWithChildren) => children,
  SettingsLinkRow: () => null,
}));
jest.mock('@/components/support/SupportAdminLink', () => ({ SupportAdminLink: () => null }));
jest.mock('@/components/ui/Button', () => ({ Button: () => null }));

type Node = { props: Record<string, unknown>; children: (Node | string)[] };
type Renderer = { root: { findAllByType: (type: unknown) => Node[]; findAllByProps: (props: Record<string, unknown>) => Node[] }; unmount: () => void };
const textOf = (n: Node | string): string => typeof n === 'string' ? n : n.children.map(textOf).join('');
let view: Renderer;
const render = async () => {
  await act(async () => { view = TestRenderer.create(<SettingsScreen />) as unknown as Renderer; });
};
beforeEach(() => {
  jest.clearAllMocks();
  mockProfile = { displayName: 'Player', username: 'player', sound: true, startPlayerAnimation: true, gamesPlayed: 4, gamesWon: 3, totalScore: 12.5 };
});
afterEach(async () => { await act(async () => view?.unmount()); });
it('shows the four cumulative counters and refreshes the existing profile on entry', async () => {
  await render();
  for (const [key, value] of [['gamesPlayed', '4'], ['wins', '3'], ['winRate', '75.0%'], ['totalScore', '12.5']]) {
    const card = view.root.findAllByProps({ testID: `profile-stat-${key}` })[0];
    expect(textOf(card)).toContain(value);
  }
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  expect(view.root.findAllByType(Text).map(textOf).join(' ')).toContain(t('settings.cumulativeExplanation'));
});
it('shows a finite zero win rate for a new account', async () => {
  mockProfile = { ...mockProfile!, gamesPlayed: 0, gamesWon: 0, totalScore: 0 };
  await render();
  expect(textOf(view.root.findAllByProps({ testID: 'profile-stat-winRate' })[0])).toContain('0.0%');
});
it('does not invent zero stats when the profile has not loaded', async () => {
  mockProfile = null;
  await render();
  expect(view.root.findAllByProps({ testID: 'profile-stat-gamesPlayed' })).toHaveLength(0);
  expect(view.root.findAllByType(Text).map(textOf).join(' ')).toContain(t('settings.cumulativeUnavailable'));
});
