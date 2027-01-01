import { useLocale, useTranslations } from 'next-intl';
import type { PlayerTitleLabel } from '@contracts/titles';
import { TitleIcon } from './TitleIcon';
import styles from './WornTitle.module.scss';

/** 席の名前の下に出す、本人が付けている称号。 */
export function WornTitle({ title }: { title: PlayerTitleLabel }) {
  const t = useTranslations('titles');
  const name = title.name[useLocale() as 'ja' | 'en'];
  return (
    <span className={styles.tag} title={t('seatLabel', { title: name })}>
      <TitleIcon title={title.key} size={18} />
      <span className={styles.name}>{name}</span>
    </span>
  );
}
