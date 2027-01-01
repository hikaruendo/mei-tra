import { useLocale, useTranslations } from 'next-intl';
import type { PlayerTitleLabel } from '@contracts/titles';
import { TitleIcon } from './TitleIcon';
import styles from './TitleTag.module.scss';

/** プレイヤー情報の枠の下の縁に付ける、本人が付けている称号の札。付けていなければ破線の札。 */
export function TitleTag({ title }: { title: PlayerTitleLabel | null }) {
  const t = useTranslations('titles');
  const locale = useLocale() as 'ja' | 'en';
  const name = title?.name[locale];
  const label = name && t('seatLabel', { title: name });
  return (
    <p role={label && 'img'} aria-label={label} title={label} className={`${styles.tag} ${title ? '' : styles.empty}`}>
      {title && <span className={styles.picture}><TitleIcon title={title.key} size="100%" /></span>}
      <span className={styles.name}>{name ?? t('none')}</span>
    </p>
  );
}
