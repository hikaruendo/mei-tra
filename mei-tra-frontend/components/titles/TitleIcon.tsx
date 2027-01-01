import type { CSSProperties } from 'react';
import type { PlayerTitleKey } from '@contracts/titles';
import styles from './TitleIcon.module.scss';

interface TitleIconProps {
  title: PlayerTitleKey;
  size: number | string;
  /** まだ取っていない称号。絵はそのままで、色だけがない。 */
  plain?: boolean;
}

/** 名前と必ず並べて使うので、絵そのものは読み上げない。 */
export function TitleIcon({ title, size, plain = false }: TitleIconProps) {
  const source = (theme: 'dark' | 'light') => `url('/titles/${title}-${theme}${plain ? '-plain' : ''}.webp')`;
  return (
    <span
      aria-hidden="true"
      className={styles.icon}
      style={{ '--title-size': typeof size === 'number' ? `${size}px` : size, '--title-dark': source('dark'), '--title-light': source('light') } as CSSProperties}
    />
  );
}
