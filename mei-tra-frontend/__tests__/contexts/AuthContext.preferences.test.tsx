import { act, fireEvent, render, screen } from '@testing-library/react';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { updateUserProfileViaApi } from '@/lib/api/user-profile';
import { DEFAULT_USER_PREFERENCES } from '@/lib/preferences';

const mockSession = {
  access_token: `x.${btoa(JSON.stringify({ exp: 4102444800 }))}.x`,
  expires_at: 4102444800,
  user: { id: 'user-1', email: 'test@example.com' },
};

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: mockSession }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
    },
  },
}));

jest.mock('@/lib/api/user-profile', () => ({
  fetchUserProfileViaApi: jest.fn(),
  updateUserProfileViaApi: jest.fn(),
}));

const updateMock = jest.mocked(updateUserProfileViaApi);
const sentThemes = () => updateMock.mock.calls.map(([, , payload]) => payload.preferences?.theme);

function ThemeButton() {
  const { user, resolvedTheme, setThemePreference } = useAuth();
  return (
    <button onClick={() => void setThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark')}>
      {user ? resolvedTheme : 'loading'}
    </button>
  );
}

describe('AuthContext の表示設定の保存', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    updateMock.mockReset();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const { fetchUserProfileViaApi } = jest.requireMock('@/lib/api/user-profile');
    fetchUserProfileViaApi.mockResolvedValue({
      id: 'user-1',
      username: 'u',
      displayName: 'u',
      preferences: DEFAULT_USER_PREFERENCES,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function pressTwice() {
    render(<AuthProvider><ThemeButton /></AuthProvider>);
    await act(async () => { await jest.advanceTimersByTimeAsync(100); });
    fireEvent.click(screen.getByRole('button', { name: 'dark' }));
    fireEvent.click(screen.getByRole('button', { name: 'light' }));
    await act(async () => { await jest.advanceTimersByTimeAsync(100); });
    expect(screen.getByRole('button', { name: 'dark' })).toBeInTheDocument();
  }

  it('続けて押したとき、前の保存が終わってから次を送る', async () => {
    let finishFirst!: () => void;
    updateMock.mockImplementationOnce(() => new Promise((resolve) => {
      finishFirst = () => resolve({} as never);
    }));
    await pressTwice();
    expect(sentThemes()).toEqual(['light']);
    await act(async () => {
      finishFirst();
      await jest.advanceTimersByTimeAsync(100);
    });
    expect(sentThemes()).toEqual(['light', 'dark']);
  });

  it('前の保存が止まっても、次の保存を送る', async () => {
    updateMock.mockImplementationOnce(() => new Promise(() => {}));
    await pressTwice();
    expect(sentThemes()).toEqual(['light']);
    await act(async () => { await jest.advanceTimersByTimeAsync(10_000); });
    expect(sentThemes()).toEqual(['light', 'dark']);
  });

  it('プロフィールを読み込む前に押すと、変えた設定だけを送り、読み込んだあとも残す', async () => {
    const { fetchUserProfileViaApi } = jest.requireMock('@/lib/api/user-profile');
    let finishLoad!: () => void;
    fetchUserProfileViaApi.mockImplementationOnce(() => new Promise((resolve) => {
      finishLoad = () => resolve({
        id: 'user-1',
        username: 'u',
        displayName: 'u',
        preferences: { ...DEFAULT_USER_PREFERENCES, sound: false, gameLogLearningEnabled: false },
      });
    }));
    updateMock.mockResolvedValue({} as never);
    render(<AuthProvider><ThemeButton /></AuthProvider>);
    await act(async () => { await jest.advanceTimersByTimeAsync(100); });
    fireEvent.click(screen.getByRole('button', { name: 'dark' }));
    await act(async () => { await jest.advanceTimersByTimeAsync(100); });
    expect(updateMock.mock.calls.map(([, , payload]) => payload)).toEqual([{ preferences: { theme: 'light' } }]);

    await act(async () => {
      finishLoad();
      await jest.advanceTimersByTimeAsync(100);
    });
    expect(screen.getByRole('button', { name: 'light' })).toBeInTheDocument();
    expect(JSON.parse(sessionStorage.getItem('auth_profile_cache')!).profile.preferences)
      .toMatchObject({ theme: 'light', sound: false, gameLogLearningEnabled: false });
  });
});
