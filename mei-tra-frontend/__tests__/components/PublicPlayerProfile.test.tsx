import type { ReactNode } from 'react';
import { render, screen, within } from '@testing-library/react';
import { PublicPlayerProfile } from '@/components/profile/PublicPlayerProfile';
import LeaderboardPage from '@/app/[locale]/leaderboard/page';

const mockProfile = { id: 'player-id', displayName: 'Sample', avatarUrl: null, records: { normal: { gamesPlayed: 1, gamesWon: 0, gamesLost: 1, winRate: 0 }, pro: { gamesPlayed: 0, gamesWon: 0, gamesLost: 0, winRate: 0 } } };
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

afterEach(() => { mockState.error = null; });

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
