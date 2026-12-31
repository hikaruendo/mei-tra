import { useTranslations } from 'next-intl';
import type { PlayerTitleKey } from '@contracts/titles';
import { TitleIcon } from './TitleIcon';
import styles from './WornTitle.module.scss';

/** 席の名前の下に出す、本人が付けている称号。 */
export function WornTitle({ title }: { title: PlayerTitleKey }) {
  const t = useTranslations('titles');
  const name = t(`names.${title}`);
  return (
    <span className={styles.tag} title={t('seatLabel', { title: name })}>
      <TitleIcon title={title} size={18} />
      <span className={styles.name}>{name}</span>
    </span>
  );
}
