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

jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    themePreference: 'dark',
    fontSizePreference: 'standard',
    setThemePreference: setThemePreferenceMock,
    setFontSizePreference: setFontSizePreferenceMock,
  }),
}));

const setBgmEnabledMock = jest.fn();
let mockBgmEnabled = true;

jest.mock('@/contexts/BgmContext', () => ({
  useBgmSetting: () => ({ enabled: mockBgmEnabled, setEnabled: setBgmEnabledMock }),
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
      fontSizeStandard: '標準',
      fontSizeLarge: '大きめ',
      fontSizeXLarge: '特大',
      fontSizeXXLarge: '特大',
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

  it('opens the font size menu and updates the selected preset', () => {
    render(<Navigation />);

    fireEvent.click(screen.getByRole('button', { name: '文字サイズ: 標準' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /特大/ }));

    expect(setFontSizePreferenceMock).toHaveBeenCalledWith('xlarge');
    expect(screen.queryByRole('menuitemradio')).not.toBeInTheDocument();
  });

  it('shows the configured font size options', () => {
    render(<Navigation />);

    expect(screen.getAllByRole('button', { name: /文字サイズ:/ })).toHaveLength(3);
    expect(screen.getByRole('button', { name: '文字サイズ: 標準 1.0x' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '文字サイズ: 特大 2.0x' })).toBeInTheDocument();
  });

  it('offers only standard and extra large in the menu', () => {
    render(<Navigation />);
    fireEvent.click(screen.getByRole('button', { name: '文字サイズ: 標準' }));
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(2);
    expect(screen.getByRole('menuitemradio', { name: /標準/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('menuitemradio', { name: /特大/ })).toBeInTheDocument();
  });

  it('opens the theme menu and updates the theme', () => {
    render(<Navigation />);

    fireEvent.click(screen.getByRole('button', { name: /テーマ/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /ライト/ }));

    expect(setThemePreferenceMock).toHaveBeenCalledWith('light');
  });

  it('switches the locale from the language menu', () => {
    render(<Navigation />);

    fireEvent.click(screen.getByRole('button', { name: /言語/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /English/ }));

    expect(replaceMock).toHaveBeenCalledWith('/rooms', { locale: 'en' });
  });

  it('shows social links in the shared navigation', () => {
    render(<Navigation />);

    fireEvent.click(screen.getByRole('button', { name: 'コミュニティ' }));

    const communityMenu = screen.getByRole('menu', { name: 'コミュニティ' });
    expect(within(communityMenu).getByRole('menuitem', { name: /^Discord/ })).toBeInTheDocument();
    expect(within(communityMenu).getByRole('menuitem', { name: /^X/ })).toBeInTheDocument();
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

    fireEvent.click(screen.getByRole('button', { name: /テーマ/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /ライト/ }));

    expect(setThemePreferenceMock).toHaveBeenCalledWith('light');
  });
});
