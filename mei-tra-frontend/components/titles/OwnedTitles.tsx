import { useLocale, useTranslations } from 'next-intl';
import type { PlayerTitleLabel } from '@contracts/titles';
import { TitleIcon } from './TitleIcon';
import styles from './OwnedTitles.module.scss';

/** ほかの人のプロフィールに出す、持っている称号。 */
export function OwnedTitles({ titles }: { titles: PlayerTitleLabel[] }) {
  const t = useTranslations('titles');
  const locale = useLocale() as 'ja' | 'en';
  if (titles.length === 0) return null;
  return (
    <section className={styles.section}>
      <h2>{t('title')}</h2>
      <ul>
        {titles.map(({ key, name }) => (
          <li key={key}>
            <TitleIcon title={key} size={56} />
            <span>{name[locale]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
