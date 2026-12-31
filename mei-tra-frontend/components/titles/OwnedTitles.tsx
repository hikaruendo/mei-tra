import { useTranslations } from 'next-intl';
import type { PlayerTitleKey } from '@contracts/titles';
import { TitleIcon } from './TitleIcon';
import styles from './OwnedTitles.module.scss';

/** ほかの人のプロフィールに出す、持っている称号。 */
export function OwnedTitles({ titles }: { titles: PlayerTitleKey[] }) {
  const t = useTranslations('titles');
  if (titles.length === 0) return null;
  return (
    <section className={styles.section}>
      <h2>{t('title')}</h2>
      <ul>
        {titles.map((title) => (
          <li key={title}>
            <TitleIcon title={title} size={56} />
            <span>{t(`names.${title}`)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
