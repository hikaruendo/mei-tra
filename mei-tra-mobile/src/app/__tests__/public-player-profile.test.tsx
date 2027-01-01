import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Modal, Text } from 'react-native';
import LeaderboardScreen from '../leaderboard';
import PublicPlayerProfileScreen from '../players/[userId]';
import { SettingsScaffold } from '@/components/settings/SettingsScaffold';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;
const mockProfile = {
  id: 'player-id', displayName: 'Sample', avatarUrl: null as string | null,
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
jest.mock('@/i18n', () => ({ t: (key: string) => key }));

type Node = { props: Record<string, unknown>; children: (Node | string)[] };
type Renderer = { root: { findAllByType: (type: unknown) => Node[]; findAllByProps: (props: Record<string, unknown>) => Node[]; findByType: (type: unknown) => Node }; unmount: () => void };
const textOf = (node: Node | string): string => typeof node === 'string' ? node : node.children.map(textOf).join('');
let renderer: Renderer;
async function render(element: React.ReactElement) {
  await act(async () => { renderer = TestRenderer.create(element) as unknown as Renderer; });
  return renderer;
}
afterEach(async () => { await act(async () => { renderer?.unmount(); }); });
beforeEach(() => { jest.clearAllMocks(); mockState.error = null; mockProfile.avatarUrl = null; mockCanGoBack = true; });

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
