import { splitSuitMarks } from '@meitra/game-client/suit-marks';
import styles from './index.module.scss';

/** 文の中の♥♦を赤、♠♣を本文の色にする。 */
export function SuitMarks({ children }: { children: string }) {
  return splitSuitMarks(children).map(({ text, color }, index) =>
    color ? (
      <span key={index} className={styles[color]}>
        {text}
      </span>
    ) : (
      text
    ),
  );
}
