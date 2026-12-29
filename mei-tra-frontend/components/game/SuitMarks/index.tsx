import { splitSuitMarks } from '@meitra/game-client/suit-marks';
import styles from './index.module.scss';

/**
 * 文の中の♥♦を赤、♠♣を本文の色にする。
 * 親が flex でも文が途中で分かれないよう、全体を 1 つの span に入れる。
 */
export function SuitMarks({ children }: { children: string }) {
  return (
    <span>
      {splitSuitMarks(children).map(({ text, color }, index) =>
        color ? (
          <span key={index} className={styles[color]}>
            {text}
          </span>
        ) : (
          text
        ),
      )}
    </span>
  );
}
