import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Modal, Text } from 'react-native';
import type { PlayerTitleLabel } from '@meitra/contracts/titles';
import LeaderboardScreen from '../leaderboard';
import PublicPlayerProfileScreen from '../players/[userId]';
import { SettingsScaffold } from '@/components/settings/SettingsScaffold';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;
const mockProfile = {
  id: 'player-id', displayName: 'Sample', avatarUrl: null as string | null,
  wornTitle: undefined as PlayerTitleLabel | null | undefined, titles: undefined as PlayerTitleLabel[] | undefined,
  records: { normal: { gamesPlayed: 7, gamesWon: 4, gamesLost: 3, winRate: 57.1 }, pro: { gamesPlayed: 0, gamesWon: 0, gamesLost: 0, winRate: 0 } },
};
const mockState = { profile: mockProfile, loading: false, error: null as 'notFound' | null };
jest.mock('expo-router', () => ({
  Redirect: () => null,
  useRouter: () => ({ push: mockPush, back: mockBack, replace: mockReplace, canGoBack: () => mockCanGoBack }),
  useLocalSearchParams: () => ({ userId: 'player-id' }),
}));
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'viewer' }, loading: false, getAccessToken: jest.fn() }) }));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));
jest.mock('@/hooks/usePublicPlayerProfile', () => ({ usePublicPlayerProfile: () => mockState }));
jest.mock('@/hooks/useLeaderboard', () => ({ useLeaderboard: () => ({ leaderboard: { minimumGames: 1, entries: [{ userId: 'player-id', displayName: 'Sample', rank: 1, gamesPlayed: 7, gamesWon: 4, winRate: 57.1, avatarUrl: null }], me: null }, isLoading: false, hasError: false }) }));
jest.mock('@/components/settings/SettingsScaffold', () => ({
  SettingsScaffold: ({ children }: React.PropsWithChildren) => children,
  SettingsCard: ({ children, title }: React.PropsWithChildren<{ title?: string }>) => <>{title}{children}</>,
}));
jest.mock('@/components/ui/Button', () => ({ Button: () => null }));
jest.mock('@/i18n', () => ({ t: (key: string) => key, getLocale: () => 'ja' }));

type Node = { props: Record<string, unknown>; children: (Node | string)[] };
type Renderer = { root: { findAllByType: (type: unknown) => Node[]; findAllByProps: (props: Record<string, unknown>) => Node[]; findByType: (type: unknown) => Node }; unmount: () => void };
const textOf = (node: Node | string): string => typeof node === 'string' ? node : node.children.map(textOf).join('');
let renderer: Renderer;
async function render(element: React.ReactElement) {
  await act(async () => { renderer = TestRenderer.create(element) as unknown as Renderer; });
  return renderer;
}
afterEach(async () => { await act(async () => { renderer?.unmount(); }); });
beforeEach(() => { jest.clearAllMocks(); mockState.error = null; mockProfile.displayName = 'Sample'; mockProfile.avatarUrl = null; mockProfile.wornTitle = undefined; mockProfile.titles = undefined; mockCanGoBack = true; });

it('opens the player from the whole leaderboard row', async () => {
  const view = await render(<LeaderboardScreen />);
  const link = view.root.findAllByProps({ accessibilityRole: 'link' })[0];
  expect(textOf(link)).toContain('Sample');
  expect(textOf(link)).toContain('57.1%');
  await act(async () => { (link.props.onPress as () => void)(); });
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/players/[userId]', params: { userId: 'player-id' } });
});

it('shows the public identity and mode records, including no games', async () => {
  const view = await render(<PublicPlayerProfileScreen />);
  const text = view.root.findAllByType(Text).map(textOf).join(' ');
  expect(text).toContain('Sample');
  expect(text).toContain('57.1%');
  expect(text).toContain('—');
  expect(text).toContain('publicProfile.losses');
});

it('hides stale profile details for an unavailable player', async () => {
  mockState.error = 'notFound';
  const view = await render(<PublicPlayerProfileScreen />);
  const text = view.root.findAllByType(Text).map(textOf).join(' ');
  expect(text).toContain('publicProfile.notFound');
  expect(text).not.toContain('Sample');
});

it.each([true, false])('returns to the ranking with history=%s', async (hasHistory) => {
  mockCanGoBack = hasHistory;
  const view = await render(<PublicPlayerProfileScreen />);
  await act(async () => { (view.root.findByType(SettingsScaffold).props.onBack as () => void)(); });
  if (hasHistory) expect(mockBack).toHaveBeenCalledTimes(1);
  else expect(mockReplace).toHaveBeenCalledWith('/leaderboard');
});

it('enlarges the avatar when it is pressed and closes it again', async () => {
  mockProfile.avatarUrl = 'https://example.test/avatar.webp';
  const view = await render(<PublicPlayerProfileScreen />);
  const press = async (testID: string) => act(async () => {
    (view.root.findAllByProps({ testID }).find((node) => node.props.onPress)!.props.onPress as () => void)();
  });
  expect(view.root.findByType(Modal).props.visible).toBe(false);
  await press('enlarge-avatar');
  expect(view.root.findByType(Modal).props.visible).toBe(true);
  await press('enlarged-avatar');
  expect(view.root.findByType(Modal).props.visible).toBe(false);
});

it('has nothing to enlarge for a player without an avatar', async () => {
  const view = await render(<PublicPlayerProfileScreen />);
  expect(view.root.findAllByProps({ testID: 'enlarge-avatar' })).toHaveLength(0);
});

it.each([true, false])('shows only the title the player is wearing (wearing=%s)', async (wearing) => {
  const kaomise: PlayerTitleLabel = { key: 'kaomise', name: { ja: '顔見世', en: 'New Face' } };
  const quartet: PlayerTitleLabel = { key: 'quartet', name: { ja: '四人衆', en: 'Table of Four' } };
  mockProfile.titles = [kaomise, quartet];
  mockProfile.wornTitle = wearing ? kaomise : null;
  const view = await render(<PublicPlayerProfileScreen />);
  const texts = view.root.findAllByType(Text).map(textOf);
  expect(texts.filter((text) => text === '顔見世')).toHaveLength(wearing ? 1 : 0);
  expect(texts.filter((text) => text === 'titles.none')).toHaveLength(wearing ? 0 : 1);
  expect(texts).not.toContain('四人衆');
  expect(view.root.findAllByProps({ accessibilityLabel: 'titles.seatLabel' }).length > 0).toBe(wearing);
});

it('shows no title sticker while the server has titles switched off', async () => {
  const view = await render(<PublicPlayerProfileScreen />);
  expect(view.root.findAllByType(Text).map(textOf)).not.toContain('titles.none');
});

it('shows a long name in full, below the portrait and the title sticker', async () => {
  const name = 'さくらの花びらが舞い散る春の夜に';
  mockProfile.displayName = name;
  mockProfile.wornTitle = null;
  const view = await render(<PublicPlayerProfileScreen />);
  const texts = view.root.findAllByType(Text);
  const shown = texts.find((text) => textOf(text) === name)!;
  expect(shown.props.numberOfLines).toBeUndefined();
  expect(texts.indexOf(shown)).toBeGreaterThan(texts.findIndex((text) => textOf(text) === 'titles.none'));
});
