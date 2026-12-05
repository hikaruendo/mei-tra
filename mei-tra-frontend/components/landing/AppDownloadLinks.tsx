'use client';

import { useTranslations } from 'next-intl';
import styles from './AppDownloadLinks.module.scss';

export function AppDownloadLinks() {
  const t = useTranslations('landing.mobileApp');

  return (
    <nav className={styles.downloads} aria-label={t('title')}>
      <p className={styles.title}>{t('title')}</p>
      <div className={styles.links}>
        <a
          className={styles.storeLink}
          href="https://apps.apple.com/app/id6806316511"
          aria-label={t('appStoreLabel')}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className={styles.platform}>iPhone</span>
          <span className={styles.storeName}>App Store <span aria-hidden="true">↗</span></span>
        </a>
        <a
          className={styles.storeLink}
          href="https://play.google.com/store/apps/details?id=com.kando1.meitra"
          aria-label={t('googlePlayLabel')}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className={styles.platform}>Android</span>
          <span className={styles.storeName}>Google Play <span aria-hidden="true">↗</span></span>
        </a>
      </div>
    </nav>
  );
}
