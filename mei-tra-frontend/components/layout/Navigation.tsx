'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { usePathname, useRouter, Link } from '@/i18n/routing';
import { useBgmSwitch } from '@/contexts/BgmContext';
import { useAuth } from '@/hooks/useAuth';
import {
  MoonIcon,
  MusicIcon,
  MusicOffIcon,
  SunIcon,
} from '@/components/icons/UIIcons';
import { UserProfile } from '@/components/profile/UserProfile';
import styles from './Navigation.module.scss';

interface NavigationProps {
  gameStarted?: boolean;
  inRoom?: boolean;
}

export function Navigation({ gameStarted = false, inRoom = false }: NavigationProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const t = useTranslations('nav');
  const tBrand = useTranslations('common');
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const {
    fontSizePreference,
    setFontSizePreference,
    setThemePreference,
    resolvedTheme,
  } = useAuth();
  const { enabled: bgmEnabled, setEnabled: setBgmEnabled } = useBgmSwitch();
  const BgmIcon = bgmEnabled ? MusicIcon : MusicOffIcon;
  const bgmTitle = `${t('bgmLabel')}: ${t(bgmEnabled ? 'bgmOn' : 'bgmOff')}`;

  const currentLocale = locale === 'en' ? 'en' : 'ja';

  const toggleMobileMenu = () => {
    setIsMobileMenuOpen((prev) => !prev);
  };

  const closeMobileMenu = () => {
    setIsMobileMenuOpen(false);
  };

  const nextLocale = currentLocale === 'ja' ? 'en' : 'ja';
  const switchLocale = () => {
    router.replace(pathname, { locale: nextLocale });
  };

  // ホームページでルーム入室中（待機・プレイ問わず）は言語切替を非表示にする
  // ロケール切替によるページリマウントで接続が切断されるのを防ぐため
  const shouldHideLangSwitcher = pathname === '/' && (gameStarted || inRoom);

  const isDark = resolvedTheme === 'dark';
  const ThemeIcon = isDark ? MoonIcon : SunIcon;
  const themeValue = t(isDark ? 'themeDark' : 'themeLight');
  const themeTitle = `${t('themeLabel')}: ${themeValue}`;
  const toggleTheme = () => void setThemePreference(isDark ? 'light' : 'dark');

  const isLargeText = fontSizePreference !== 'standard';
  const fontSizeValue = t(isLargeText ? 'fontSizeLarge' : 'fontSizeSmall');
  const fontSizeTitle = `${t('fontSizeLabel')}: ${fontSizeValue}`;
  const toggleFontSize = () => void setFontSizePreference(isLargeText ? 'standard' : 'xlarge');

  const textSizeMark = (
    <span className={styles.textSizeMark} data-size={isLargeText ? 'large' : 'small'} aria-hidden="true">
      <span>A</span>
      <span>A</span>
    </span>
  );

  const languageTitle = `${t('languageLabel')}: ${t(currentLocale === 'ja' ? 'languageJapanese' : 'languageEnglish')}`;
  const unavailableDuringGameMessage = t('unavailableDuringGame');

  const renderGameSafeLink = (
    href: '/' | '/rooms' | '/leaderboard' | '/docs',
    className: string,
    children: ReactNode,
    onClick?: () => void,
  ) => {
    if (gameStarted) {
      return (
        <span
          className={`${className} ${styles.disabledNavigationLink}`}
          aria-disabled="true"
          title={unavailableDuringGameMessage}
        >
          {children}
        </span>
      );
    }

    return (
      <Link href={href} className={className} onClick={onClick}>
        {children}
      </Link>
    );
  };

  return (
    <nav className={`${styles.navigation} ${gameStarted ? styles.gameNavigation : ''}`}>
      <div className={styles.container}>
        <div className={styles.content}>
          <div className={styles.brand}>
            {renderGameSafeLink(
              '/',
              styles.brandLink,
              <span
                className={styles.wordmark}
                lang={currentLocale}
                role="img"
                aria-label={tBrand('logo')}
              />,
              closeMobileMenu,
            )}
          </div>

          <div className={styles.desktopMenu}>
            <div className={styles.primaryNav}>
              {renderGameSafeLink('/rooms', styles.navLink, t('rooms'))}
              {renderGameSafeLink('/leaderboard', styles.navLink, t('leaderboard'))}
              {renderGameSafeLink('/docs', styles.navLink, t('tutorial'))}
            </div>

            <div className={styles.utilityRail}>
              <button
                type="button"
                className={styles.utilityTrigger}
                onClick={() => setBgmEnabled(!bgmEnabled)}
                aria-pressed={bgmEnabled}
                aria-label={t('bgmLabel')}
                title={bgmTitle}
              >
                <BgmIcon size="1.2rem" />
              </button>

              <button
                type="button"
                className={styles.utilityTrigger}
                onClick={toggleTheme}
                aria-label={themeTitle}
                title={themeTitle}
              >
                <ThemeIcon size="1.2rem" />
              </button>

              <button
                type="button"
                className={styles.utilityTrigger}
                onClick={toggleFontSize}
                aria-label={fontSizeTitle}
                title={fontSizeTitle}
              >
                {textSizeMark}
              </button>

              {!shouldHideLangSwitcher && (
                <button
                  type="button"
                  className={styles.utilityTrigger}
                  onClick={switchLocale}
                  aria-label={languageTitle}
                  title={languageTitle}
                >
                  <span className={styles.utilityMark} aria-hidden="true">
                    {currentLocale === 'ja' ? '日' : 'EN'}
                  </span>
                </button>
              )}

              <UserProfile variant="compact" isGameInProgress={gameStarted} />
            </div>
          </div>

          <button
            className={`${styles.mobileMenuButton} ${isMobileMenuOpen ? styles.active : ''}`}
            onClick={toggleMobileMenu}
            aria-label={t('menu')}
          >
            <span></span>
            <span></span>
            <span></span>
          </button>
        </div>
      </div>

      {isMobileMenuOpen && (
        <div
          className={styles.mobileOverlay}
          onClick={closeMobileMenu}
        />
      )}

      <div className={`${styles.mobileMenu} ${isMobileMenuOpen ? styles.open : ''}`}>
        <div className={styles.mobileMenuContent}>
          {renderGameSafeLink('/rooms', styles.mobileNavLink, t('rooms'), closeMobileMenu)}
          {renderGameSafeLink('/leaderboard', styles.mobileNavLink, t('leaderboard'), closeMobileMenu)}
          {renderGameSafeLink('/docs', styles.mobileNavLink, t('tutorial'), closeMobileMenu)}
          <div className={styles.mobileSettingsSection}>
            <span className={styles.mobileSectionLabel}>{t('bgmLabel')}</span>
            <button
              type="button"
              className={styles.mobileToggleButton}
              onClick={() => setBgmEnabled(!bgmEnabled)}
              aria-pressed={bgmEnabled}
              aria-label={t('bgmLabel')}
            >
              <BgmIcon size="1.2rem" />
              {t(bgmEnabled ? 'bgmOn' : 'bgmOff')}
            </button>
          </div>
          <div className={styles.mobileSettingsSection}>
            <span className={styles.mobileSectionLabel}>{t('themeLabel')}</span>
            <button
              type="button"
              className={styles.mobileToggleButton}
              onClick={toggleTheme}
              aria-label={themeTitle}
            >
              <ThemeIcon size="1.2rem" />
              {themeValue}
            </button>
          </div>
          <div className={styles.mobileSettingsSection}>
            <span className={styles.mobileSectionLabel}>{t('fontSizeLabel')}</span>
            <button
              type="button"
              className={styles.mobileToggleButton}
              onClick={toggleFontSize}
              aria-label={fontSizeTitle}
            >
              {textSizeMark}
              {fontSizeValue}
            </button>
          </div>
          {!shouldHideLangSwitcher && (
            <button
              onClick={() => {
                switchLocale();
                closeMobileMenu();
              }}
              className={styles.langSwitcherMobile}
            >
              {currentLocale === 'ja' ? 'English' : '日本語'}
            </button>
          )}
          <div className={styles.mobileUserProfile}>
            <UserProfile isGameInProgress={gameStarted} />
          </div>
        </div>
      </div>
    </nav>
  );
}
