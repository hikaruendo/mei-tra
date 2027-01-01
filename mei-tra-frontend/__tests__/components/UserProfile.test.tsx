import type React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { UserProfile } from '@/components/profile/UserProfile';

const signOutMock = jest.fn();
const replaceMock = jest.fn();
const signedInUser = {
  id: '8dea1f1f-1234-5678-9999-abcdef123456',
  email: 'hika.blue91@gmail.com',
  profile: {
    displayName: 'hika.blue91@gmail.com',
    username: '8dea1f1f',
    avatarUrl: null,
  },
};
let mockUser: typeof signedInUser | null = signedInUser;
let mockSupportAccess = { available: false, operator: false };
jest.mock('@/hooks/useSupportAccess', () => ({
  useSupportAccess: () => mockSupportAccess,
}));

jest.mock('@/i18n/routing', () => ({
  useRouter: () => ({ replace: replaceMock }),
  Link: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    signOut: signOutMock,
    loading: false,
  }),
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

jest.mock('next-intl', () => ({
  useTranslations: () => {
    const labels: Record<string, string> = {
      title: 'プロフィール',
      operator: '運営画面',
      edit: 'プロフィールを編集',
      profileLink: 'プロフィール',
      loading: 'プロフィールを読み込み中...',
      loginButton: 'ログイン',
      guestUser: 'ゲストユーザー',
      profileImage: 'プロフィール画像',
      accountInfo: 'アカウント情報',
      loggingOut: 'ログアウト中...',
      logout: 'ログアウト',
      community: 'コミュニティ',
      discord: 'Discord',
      x: 'X',
      externalLink: '外部リンク',
      unavailableDuringGame: '対局中はこの操作を行えません',
    };

    return (key: string) => labels[key] ?? key;
  },
}));

jest.mock('@/components/auth/AuthModal', () => ({
  AuthModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div>ログイン画面</div> : null),
}));

describe('UserProfile', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = signedInUser;
    mockSupportAccess = { available: false, operator: false };
    signOutMock.mockResolvedValue({ error: null });
  });

  it('shows the compact account menu from the avatar trigger', () => {
    render(<UserProfile variant="compact" />);

    fireEvent.click(screen.getByRole('button', { name: /プロフィール/ }));

    expect(screen.getByRole('menu', { name: /アカウント情報/ })).toBeInTheDocument();
    expect(screen.getByText('hika.blue91@gmail.com')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'プロフィール' })).toHaveAttribute('href', '/profile');
    expect(screen.getByRole('menuitem', { name: /ログアウト/ })).toBeInTheDocument();
  });

  it('shows a profile link in the default layout', () => {
    render(<UserProfile />);

    expect(screen.getByRole('link', { name: /プロフィール/ })).toHaveAttribute('href', '/profile');
  });

  it.each(['default', 'compact'] as const)('returns to the localized landing page after logout from the %s menu', async (variant) => {
    let finishSignOut!: (value: { error: null }) => void;
    signOutMock.mockImplementationOnce(() => new Promise((resolve) => {
      finishSignOut = resolve;
    }));
    render(<UserProfile variant={variant} />);
    if (variant === 'compact') {
      fireEvent.click(screen.getByRole('button', { name: /プロフィール/ }));
    }
    fireEvent.click(screen.getByRole(variant === 'compact' ? 'menuitem' : 'button', { name: 'ログアウト' }));
    expect(signOutMock).toHaveBeenCalledTimes(1);
    expect(replaceMock).not.toHaveBeenCalled();
    finishSignOut({ error: null });
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/'));
  });

  it('stays on the current page if logout fails', async () => {
    const error = new Error('Logout failed');
    const logError = jest.spyOn(console, 'error').mockImplementation(() => {});
    signOutMock.mockResolvedValueOnce({ error });
    render(<UserProfile />);
    fireEvent.click(screen.getByRole('button', { name: 'ログアウト' }));
    await waitFor(() => expect(logError).toHaveBeenCalledWith('Sign out error:', error));
    expect(replaceMock).not.toHaveBeenCalled();
    logError.mockRestore();
  });

  it('uses disabled buttons for profile and logout during a game', () => {
    render(<UserProfile isGameInProgress />);

    const profileButton = screen.getByRole('button', { name: /プロフィール/ });
    expect(profileButton).toBeDisabled();
    expect(profileButton).toHaveAttribute('title', '対局中はこの操作を行えません');

    const logoutButton = screen.getByRole('button', { name: 'ログアウト' });
    expect(logoutButton).toBeDisabled();
    expect(logoutButton).toHaveAttribute('title', '対局中はこの操作を行えません');
  });

  it('uses a disabled button for profile in the compact menu during a game', () => {
    render(<UserProfile variant="compact" isGameInProgress />);

    fireEvent.click(screen.getByRole('button', { name: /プロフィール/ }));

    const profileButton = screen.getByRole('menuitem', { name: 'プロフィール' });
    expect(profileButton).toBeDisabled();
    expect(profileButton).toHaveAttribute('title', '対局中はこの操作を行えません');
  });
  it.each(['default', 'compact'] as const)('shows an operator entry in the %s profile menu only for an operator', (variant) => {
    mockSupportAccess = { available: true, operator: true };
    const view = render(<UserProfile variant={variant} />);
    if (variant === 'compact') fireEvent.click(screen.getByRole('button', { name: /プロフィール/ }));
    const entry = screen.getByRole(variant === 'compact' ? 'menuitem' : 'link', { name: '運営画面' });
    expect(entry).toHaveAttribute('href', '/support/admin');
    mockSupportAccess = { available: true, operator: false };
    view.rerender(<UserProfile variant={variant} />);
    expect(screen.queryByText('運営画面')).not.toBeInTheDocument();
  });

  it.each(['default', 'compact'] as const)('hides the operator entry during a game in the %s layout', (variant) => {
    mockSupportAccess = { available: true, operator: true };
    render(<UserProfile variant={variant} isGameInProgress />);
    if (variant === 'compact') fireEvent.click(screen.getByRole('button', { name: /プロフィール/ }));
    expect(screen.queryByText('運営画面')).not.toBeInTheDocument();
  });

  it.each([
    ['ログイン中', 'compact', false],
    ['ログイン中', 'default', false],
    ['対局中', 'compact', true],
    ['対局中', 'default', true],
    ['未ログイン', 'compact', false],
    ['未ログイン', 'default', false],
  ] as const)('%sの%sメニューからコミュニティを開ける', (state, variant, isGameInProgress) => {
    if (state === '未ログイン') mockUser = null;
    render(<UserProfile variant={variant} isGameInProgress={isGameInProgress} />);
    if (variant === 'compact') fireEvent.click(screen.getByRole('button', { name: /プロフィール/ }));
    const role = variant === 'compact' ? 'menuitem' : 'link';
    expect(screen.getByRole(role, { name: /^Discord/ })).toHaveAttribute('href', 'https://discord.gg/4TP7wvwA6c');
    expect(screen.getByRole(role, { name: /^X/ })).toHaveAttribute('href', 'https://x.com/meitra_');
  });

  it('未ログインのメニューからログイン画面を開ける', () => {
    mockUser = null;
    render(<UserProfile variant="compact" />);
    fireEvent.click(screen.getByRole('button', { name: 'プロフィール' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'ログイン' }));
    expect(screen.getByText('ログイン画面')).toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
