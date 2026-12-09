import type React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GameLogNotice } from '@/components/profile/GameLogNotice';
import { ProfilePage } from '@/components/profile/ProfilePage';

let mockSearchParams = new URLSearchParams();
const mockReplace = jest.fn();
const mockUpdate = jest.fn();
const mockRefresh = jest.fn();
const mockProfile = {
  id: 'viewer', username: 'viewer', displayName: 'Viewer',
  createdAt: new Date(), updatedAt: new Date(), lastSeenAt: new Date(),
  gamesPlayed: 0, gamesWon: 0, totalScore: 0,
  preferences: { gameLogLearningEnabled: true },
};
let mockLoadedProfile: typeof mockProfile | undefined = mockProfile;
jest.mock('next/navigation', () => ({ useSearchParams: () => mockSearchParams }));
jest.mock('next-intl', () => ({ useLocale: () => 'ja', useTranslations: () => (key: string) => key }));
jest.mock('@/i18n/routing', () => ({
  useRouter: () => ({ replace: mockReplace }),
  Link: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props}>{children}</a>,
}));
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({
  user: { id: 'viewer', isAnonymous: true, profile: mockLoadedProfile }, loading: false,
  getAccessToken: async () => 'test-token', refreshUserProfile: mockRefresh,
}) }));
jest.mock('@/components/layout/Navigation', () => ({ Navigation: () => null }));
jest.mock('@/components/auth/AuthModal', () => ({ AuthModal: () => null }));
jest.mock('@/components/auth/UpgradeAccountForm', () => ({ UpgradeAccountForm: () => null }));
jest.mock('@/components/profile/ProfileRecentMatchesSection', () => ({ ProfileRecentMatchesSection: () => null }));
jest.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }));
jest.mock('@/app/socket', () => ({ getExistingSocket: () => null }));
jest.mock('@/lib/api/user-profile', () => ({ updateUserProfileViaApi: (...args: unknown[]) => mockUpdate(...args) }));
jest.mock('@/lib/utils/profileUtils', () => ({ clearPlayerProfileCache: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  mockLoadedProfile = mockProfile;
  mockSearchParams = new URLSearchParams();
  Element.prototype.scrollIntoView = jest.fn();
});

it('案内のリンクから編集ボタンを経由せず学習設定を表示してフォーカスする', () => {
  const notice = render(<GameLogNotice />);
  const href = screen.getByRole('link', { name: 'settings' }).getAttribute('href')!;
  const url = new URL(href, 'https://example.test');
  mockSearchParams = url.searchParams;
  notice.unmount();
  render(<ProfilePage />);
  const setting = screen.getByRole('checkbox', { name: 'gameLogLearning' });
  expect(setting).toHaveFocus();
  expect(setting.scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
  expect(mockUpdate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
  expect(mockReplace).toHaveBeenCalledWith('/profile', { scroll: false });
  expect(mockUpdate).not.toHaveBeenCalled();
});

it.each(['', 'settings=unknown'])('通常のプロフィールは閲覧表示で、編集ボタンからも設定を開ける: %s', (query) => {
  mockSearchParams = new URLSearchParams(query);
  render(<ProfilePage />);
  expect(screen.queryByRole('checkbox', { name: 'gameLogLearning' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'editButton' }));
  expect(screen.getByRole('checkbox', { name: 'gameLogLearning' })).toBeChecked();
});

it('プロフィールの読込後に学習設定を表示してフォーカスする', () => {
  mockSearchParams = new URLSearchParams('settings=game-log');
  mockLoadedProfile = undefined;
  const { rerender } = render(<ProfilePage />);
  expect(screen.queryByRole('checkbox', { name: 'gameLogLearning' })).not.toBeInTheDocument();
  mockLoadedProfile = mockProfile;
  rerender(<ProfilePage />);
  expect(screen.getByRole('checkbox', { name: 'gameLogLearning' })).toHaveFocus();
});

it('案内から開いた設定を既存の保存処理で更新し、閲覧画面へ戻る', async () => {
  mockSearchParams = new URLSearchParams('settings=game-log');
  mockUpdate.mockResolvedValue({ ...mockProfile, preferences: { gameLogLearningEnabled: false } });
  const { rerender } = render(<ProfilePage />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'gameLogLearning' }));
  fireEvent.click(screen.getByRole('button', { name: 'save' }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/profile', { scroll: false }));
  expect(mockUpdate).toHaveBeenCalledWith('viewer', 'test-token', expect.objectContaining({ preferences: expect.objectContaining({ gameLogLearningEnabled: false }) }));
  mockSearchParams = new URLSearchParams();
  rerender(<ProfilePage />);
  expect(screen.queryByRole('checkbox', { name: 'gameLogLearning' })).not.toBeInTheDocument();
});
