'use client';

import { TUTORIAL_CHAPTER_SPANS, type TutorialChapterId } from '@meitra/game-client/tutorial';
import styles from './index.module.scss';

interface TutorialSeekBarProps {
  /** Zero-based index of the open step. */
  current: number;
  total: number;
  chapterNames: Record<TutorialChapterId, string>;
  label: string;
  /** Tells the player the bar can be dragged. */
  hint: string;
  stepLabel: string;
  onSeek: (stepIndex: number) => void;
  /** While the guide is minimized, the bar shows the button that opens it again. */
  expand?: { label: string; onPress: () => void };
}

export function TutorialSeekBar({
  current,
  total,
  chapterNames,
  label,
  hint,
  stepLabel,
  onSeek,
  expand,
}: TutorialSeekBarProps) {
  return (
    <div className={styles.seek}>
      {expand ? (
        <button
          type="button"
          className={styles.expandButton}
          onClick={expand.onPress}
          aria-label={expand.label}
          title={expand.label}
        >
          ♠
        </button>
      ) : null}
      <div className={styles.body}>
        <div className={styles.chapters}>
          {TUTORIAL_CHAPTER_SPANS.map(({ id, start, end }) => {
            const filled = Math.min(Math.max((current + 1 - start) / (end - start), 0), 1);
            const active = current >= start && current < end;
            return (
              <button
                key={id}
                type="button"
                tabIndex={-1}
                className={`${styles.chapter} ${active ? styles.activeChapter : ''} ${
                  filled === 1 && !active ? styles.doneChapter : ''
                }`}
                style={{ flexGrow: end - start }}
                onClick={() => onSeek(start)}
              >
                <span className={styles.segment}>
                  <span className={styles.segmentFill} style={{ width: `${filled * 100}%` }} />
                </span>
                <span className={styles.chapterName}>{chapterNames[id]}</span>
              </button>
            );
          })}
        </div>
        <input
          type="range"
          className={styles.range}
          min={1}
          max={total}
          step={1}
          value={current + 1}
          aria-label={label}
          aria-valuetext={stepLabel}
          onChange={(event) => onSeek(Number(event.target.value) - 1)}
        />
        <span
          className={styles.knob}
          style={{ '--seek-position': current / Math.max(total - 1, 1) } as React.CSSProperties}
          aria-hidden="true"
        >
          {current + 1}
        </span>
      </div>
      <span className={styles.hint} aria-hidden="true">
        <span className={styles.hintArrows}>⟷</span>
        {hint}
      </span>
    </div>
  );
}
