'use client';
import { useTranslations } from 'next-intl';
import styles from './SupportPanel.module.scss';
export function SupportPrivacy() {
  const t = useTranslations('support');
  return (
    <details className={styles.details}>
      <summary>{t('dataUse')}</summary>
      <p>{t('retention')}</p>
      {(t.raw('privacyParagraphs') as string[]).map((paragraph, i) => (
        <p key={i}>{paragraph}</p>
      ))}
    </details>
  );
}
