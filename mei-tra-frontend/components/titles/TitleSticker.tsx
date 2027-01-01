import { useLocale, useTranslations } from 'next-intl';
import type { PlayerTitleLabel } from '@contracts/titles';
import { TitleIcon } from './TitleIcon';
import styles from './TitleSticker.module.scss';

/** プレイヤー情報の枠の右上に貼る、本人が付けている称号のシール。付けていなければ空の丸。 */
export function TitleSticker({ title }: { title: PlayerTitleLabel | null }) {
  const t = useTranslations('titles');
  const locale = useLocale() as 'ja' | 'en';
  return (
    <p className={`${styles.sticker} ${title ? '' : styles.empty}`}>
      <span className={styles.picture}>{title && <TitleIcon title={title.key} size="100%" />}</span>
      <span>{title ? title.name[locale] : t('none')}</span>
    </p>
  );
}
