import type { ReactNode } from 'react';
import type { PlayerTitleLabel } from '@contracts/titles';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PublicPlayerProfile } from '@/components/profile/PublicPlayerProfile';
import LeaderboardPage from '@/app/[locale]/leaderboard/page';

const mockProfile = { id: 'player-id', displayName: 'Sample', avatarUrl: null as string | null, wornTitle: undefined as PlayerTitleLabel | null | undefined, titles: undefined as PlayerTitleLabel[] | undefined, records: { normal: { gamesPlayed: 1, gamesWon: 0, gamesLost: 1, winRate: 0 }, pro: { gamesPlayed: 0, gamesWon: 0, gamesLost: 0, winRate: 0 } } };
const mockState = { profile: mockProfile, loading: false, error: null as 'notFound' | null };
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'viewer' }, getAccessToken: jest.fn() }) }));
jest.mock('@/hooks/usePublicPlayerProfile', () => ({ usePublicPlayerProfile: () => mockState }));
jest.mock('@/hooks/useLeaderboard', () => ({ useLeaderboard: () => ({ leaderboard: { minimumGames: 1, entries: [{ userId: 'player-id', displayName: 'Sample', rank: 1, gamesPlayed: 1, gamesWon: 1, winRate: 100, avatarUrl: null }], me: null }, isLoading: false, hasError: false }) }));
jest.mock('@/components/layout/Navigation', () => ({ Navigation: () => null }));
jest.mock('@/components/layout/Footer', () => ({ Footer: () => null }));
jest.mock('@/components/auth/ProtectedRoute', () => ({ ProtectedRoute: ({ children }: { children: ReactNode }) => <>{children}</> }));
jest.mock('@/i18n/routing', () => ({ Link: ({ children, href, ...props }: { children: ReactNode; href: string }) => <a href={href} {...props}>{children}</a> }));
jest.mock('next-intl', () => ({
  useLocale: () => 'ja',
  useTranslations: (namespace: string) => {
    const messages = jest.requireActual('@/messages/ja.json') as Record<string, Record<string, string>>;
    return (key: string, values: Record<string, string | number> = {}) =>
      Object.entries(values).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), messages[namespace][key] ?? key);
  },
}));
const view = (children: ReactNode) => render(<>{children}</>);

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(() => { mockState.error = null; mockProfile.avatarUrl = null; mockProfile.wornTitle = undefined; mockProfile.titles = undefined; });

it('makes the entire ranking row a player profile link', () => {
  view(<LeaderboardPage />);
  const link = screen.getByRole('link', { name: 'Sampleのプロフィールを見る' });
  expect(link).toHaveAttribute('href', '/players/player-id');
  expect(within(link).getByText('100.0%')).toBeInTheDocument();
});

it('shows mode-specific ranked records and a dash for a mode with no games', () => {
  view(<PublicPlayerProfile userId="player-id" />);
  expect(screen.getByRole('heading', { name: 'Sample' })).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: '簡単モード' })).getByText('0.0%')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'プロモード' })).getByText('—')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /ランキングに戻る/ })).toHaveAttribute('href', '/leaderboard');
});

it('does not leave a player record visible after an unavailable-player result', () => {
  mockState.error = 'notFound';
  view(<PublicPlayerProfile userId="gone" />);
  expect(screen.getByRole('alert')).toHaveTextContent('このプレイヤーの情報は表示できません。');
  expect(screen.queryByRole('heading', { name: 'Sample' })).not.toBeInTheDocument();
});

it('enlarges the avatar when it is pressed, and closes it from the picture or the button', () => {
  mockProfile.avatarUrl = 'https://example.test/avatar.webp';
  view(<PublicPlayerProfile userId="player-id" />);
  const trigger = screen.getByRole('button', { name: 'Sampleのアイコンを大きく見る' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  fireEvent.click(trigger);
  const viewer = screen.getByRole('dialog', { name: 'Sampleのアイコン' });
  fireEvent.click(within(viewer).getByRole('img', { name: 'Sampleのアイコン' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('has nothing to enlarge for a player without an avatar', () => {
  view(<PublicPlayerProfile userId="player-id" />);
  expect(screen.queryByRole('button', { name: /アイコン/ })).not.toBeInTheDocument();
});

it('shows only the title the player is wearing, or an empty sticker', () => {
  const kaomise: PlayerTitleLabel = { key: 'kaomise', name: { ja: '顔見世', en: 'New Face' } };
  const quartet: PlayerTitleLabel = { key: 'quartet', name: { ja: '四人衆', en: 'Table of Four' } };
  mockProfile.titles = [kaomise, quartet];
  mockProfile.wornTitle = kaomise;
  const { unmount } = view(<PublicPlayerProfile userId="player-id" />);
  expect(screen.getAllByText('顔見世')).toHaveLength(1);
  expect(screen.getByRole('img', { name: '称号: 顔見世' })).toBeInTheDocument();
  expect(screen.queryByText('四人衆')).not.toBeInTheDocument();
  unmount();

  mockProfile.wornTitle = null;
  view(<PublicPlayerProfile userId="player-id" />);
  expect(screen.getByText('称号なし')).toBeInTheDocument();
  expect(screen.queryByText('顔見世')).not.toBeInTheDocument();
});

it('shows no title sticker while the server has titles switched off', () => {
  view(<PublicPlayerProfile userId="player-id" />);
  expect(screen.queryByText('称号なし')).not.toBeInTheDocument();
});
