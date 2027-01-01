import type React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { Navigation } from '@/components/layout/Navigation';

jest.mock('@/hooks/useSupportAccess', () => ({
  useSupportAccess: () => ({ available: false, operator: false }),
}));

const replaceMock = jest.fn();
const setThemePreferenceMock = jest.fn();
const setFontSizePreferenceMock = jest.fn();
let mockLocale = 'ja';
let mockResolvedTheme = 'dark';
let mockFontSize = 'standard';

jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    resolvedTheme: mockResolvedTheme,
    fontSizePreference: mockFontSize,
    setThemePreference: setThemePreferenceMock,
    setFontSizePreference: setFontSizePreferenceMock,
  }),
}));

const setBgmEnabledMock = jest.fn();
let mockBgmEnabled = true;

jest.mock('@/contexts/BgmContext', () => ({
  useBgmSwitch: () => ({ enabled: mockBgmEnabled, setEnabled: setBgmEnabledMock }),
}));

jest.mock('@/i18n/routing', () => ({
  Link: ({
    children,
    href,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  usePathname: () => '/rooms',
  useRouter: () => ({ replace: replaceMock }),
}));

jest.mock('next-intl', () => ({
  useLocale: () => mockLocale,
  useTranslations: () => {
    const labels: Record<string, string> = {
      rooms: 'ルーム一覧',
      logo: mockLocale === 'ja' ? '明専トランプ' : 'Meitra',
      tutorial: 'ドキュメント',
      discord: 'Discord',
      x: 'X',
      community: 'コミュニティ',
      externalLink: '外部リンク',
      menu: 'メニュー',
      bgmLabel: 'BGM',
      bgmOn: 'オン',
      bgmOff: 'オフ',
      themeLabel: 'テーマ',
      themeSystem: 'システム',
      themeLight: 'ライト',
      themeDark: 'ダーク',
      fontSizeLabel: '文字サイズ',
      fontSizeSmall: '小',
      fontSizeLarge: '大',
      unavailableDuringGame: '対局中はこの操作を行えません',
      languageLabel: '言語',
      languageJapanese: '日本語',
      languageEnglish: 'English',
    };

    return (key: string) => labels[key] ?? key;
  },
}));

jest.mock('@/components/profile/UserProfile', () => ({
  UserProfile: ({
    variant,
    isGameInProgress,
  }: {
    variant?: 'default' | 'compact';
    isGameInProgress?: boolean;
  }) => (
    <div
      data-testid={`user-profile-${variant ?? 'default'}`}
      data-game-in-progress={String(isGameInProgress ?? false)}
    >
      profile
    </div>
  ),
}));

describe('Navigation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLocale = 'ja';
    mockBgmEnabled = true;
    mockResolvedTheme = 'dark';
    mockFontSize = 'standard';
  });

  it.each([
    ['ja', '明専トランプ'],
    ['en', 'Meitra'],
  ])('ホームリンクに表示言語の手書きロゴと読み上げ名を使う (%s)', (locale, name) => {
    mockLocale = locale;
    render(<Navigation />);
    const home = screen.getByRole('link', { name });
    expect(within(home).getByRole('img', { name })).toHaveAttribute('lang', locale);
    expect(home).toHaveAttribute('href', '/');
  });

  it.each([true, false])('ヘッダーとメニューのどちらからもBGMを切り替えられる (今: %s)', (enabled) => {
    mockBgmEnabled = enabled;
    render(<Navigation gameStarted />);
    const switches = screen.getAllByRole('button', { name: 'BGM' });
    expect(switches).toHaveLength(2);
    for (const button of switches) {
      expect(button).toHaveAttribute('aria-pressed', String(enabled));
      fireEvent.click(button);
      expect(setBgmEnabledMock).toHaveBeenLastCalledWith(!enabled);
    }
    expect(setBgmEnabledMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['standard', '小', 'xlarge'],
    ['xlarge', '大', 'standard'],
  ])('文字サイズは1回押すだけで切り替わる (今: %s)', (current, label, next) => {
    mockFontSize = current;
    render(<Navigation />);
    const switches = screen.getAllByRole('button', { name: `文字サイズ: ${label}` });
    expect(switches).toHaveLength(2);
    for (const button of switches) {
      expect(button.querySelector('[data-size]')).toHaveAttribute(
        'data-size',
        current === 'standard' ? 'small' : 'large',
      );
    }
    for (const button of switches) {
      fireEvent.click(button);
      expect(setFontSizePreferenceMock).toHaveBeenLastCalledWith(next);
    }
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it.each([
    ['dark', 'ダーク', 'light'],
    ['light', 'ライト', 'dark'],
  ])('テーマは1回押すだけで、見えている色の反対に切り替わる (今: %s)', (current, label, next) => {
    mockResolvedTheme = current;
    render(<Navigation />);
    const switches = screen.getAllByRole('button', { name: `テーマ: ${label}` });
    expect(switches).toHaveLength(2);
    for (const button of switches) {
      fireEvent.click(button);
      expect(setThemePreferenceMock).toHaveBeenLastCalledWith(next);
    }
  });

  it.each([
    ['ja', '日本語', '日', 'en'],
    ['en', 'English', 'EN', 'ja'],
  ])('言語は1回押すだけで切り替わる (今: %s)', (current, label, mark, next) => {
    mockLocale = current;
    render(<Navigation />);
    const button = screen.getByRole('button', { name: `言語: ${label}` });
    expect(button).toHaveTextContent(mark);
    fireEvent.click(button);
    expect(replaceMock).toHaveBeenCalledWith('/rooms', { locale: next });
  });

  it('コミュニティのボタンはヘッダーに出さない', () => {
    render(<Navigation />);
    expect(screen.queryByRole('button', { name: 'コミュニティ' })).not.toBeInTheDocument();
  });

  it('blocks game-disrupting navigation while keeping accessibility settings available', () => {
    render(<Navigation gameStarted />);

    for (const link of screen.getAllByText(/^(ルーム一覧|ドキュメント)$/)) {
      expect(link).toHaveAttribute('aria-disabled', 'true');
      expect(link).not.toHaveAttribute('href');
    }
    expect(screen.getByRole('img', { name: '明専トランプ' }).closest('a')).toBeNull();
    expect(screen.getByTestId('user-profile-compact')).toHaveAttribute('data-game-in-progress', 'true');
    expect(screen.getByTestId('user-profile-default')).toHaveAttribute('data-game-in-progress', 'true');

    fireEvent.click(screen.getAllByRole('button', { name: /テーマ/ })[0]);

    expect(setThemePreferenceMock).toHaveBeenCalledWith('light');
  });
});
