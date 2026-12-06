'use client';
import { Link } from '@/i18n/routing';
import { useTranslations } from 'next-intl';
import styles from './SupportPanel.module.scss';
export function SupportPrivacy() {
  const t = useTranslations('support');
  return (
    <section className={styles.details}>
      <h2>{t('dataUse')}</h2>
      {(['purpose', 'retention', 'comparison'] as const).map((item) => (
        <p key={item}>
          <strong>{t(`dataUseSummary.${item}.title`)}</strong>
          <br />
          {t(`dataUseSummary.${item}.body`)}
        </p>
      ))}
      <Link href="/privacy" target="_blank" rel="noreferrer">
        {t('readPrivacy')}
      </Link>
    </section>
  );
}
