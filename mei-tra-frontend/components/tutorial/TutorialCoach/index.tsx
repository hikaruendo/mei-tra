'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  tutorialSeatId,
  type TutorialTarget,
} from '@meitra/game-client/tutorial';
import styles from './index.module.scss';

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface TutorialCoachProps {
  title: string;
  text: string;
  stepLabel: string;
  target?: TutorialTarget;
  isAction: boolean;
  autoplaying: boolean;
  minimized: boolean;
  labels: {
    back: string;
    next: string;
    actionHint: string;
    minimize: string;
    expand: string;
  };
  onNext: () => void;
  /** Absent on the first step. */
  onBack?: () => void;
  onMinimize: () => void;
  onExpand: () => void;
}

const BUBBLE_GAP = 14;
/** Leaves room for the pointer drawn above a card. */
const POINTER_GAP = 44;
const EDGE = 12;
/** Keeps the bubble off the site header. */
const HEADER_HEIGHT = 76;
const MEASURE_INTERVAL_MS = 200;
const FIELD_TARGET: TutorialTarget = { kind: 'field' };
/** Matches the bubble's width in the stylesheet. */
const BUBBLE_MAX_WIDTH = 360;

const selectorFor = (target: TutorialTarget): string => {
  switch (target.kind) {
    case 'hand':
      return '[data-hand-card]';
    case 'card':
      return `[data-hand-card=${JSON.stringify(target.card)}]`;
    case 'seat':
      return `[data-seat-id=${JSON.stringify(tutorialSeatId(target.seat))}]`;
    case 'blow':
      return '[data-game-area="blow-controls"]';
    case 'field':
      return '[data-game-area="field"]';
    case 'score':
      return '[data-game-area="scores"]';
    case 'settlement':
      return '[data-game-area="round-result"]';
  }
};

/** The box around every element the target names, in viewport pixels. */
const measure = (target: TutorialTarget | undefined): Rect | null => {
  if (!target) return null;
  const rects = Array.from(document.querySelectorAll(selectorFor(target)))
    .map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0);
  if (rects.length === 0) return null;
  const top = Math.min(...rects.map((rect) => rect.top));
  const left = Math.min(...rects.map((rect) => rect.left));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  const right = Math.max(...rects.map((rect) => rect.right));
  return { top, left, width: right - left, height: bottom - top };
};

const sameRect = (a: Rect | null, b: Rect | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    Math.round(a.top) === Math.round(b.top) &&
    Math.round(a.left) === Math.round(b.left) &&
    Math.round(a.width) === Math.round(b.width) &&
    Math.round(a.height) === Math.round(b.height));

// Cards slide in and panels open after the step changes, so the target is
// measured again on a short interval instead of once.
function useTargetRect(target: TutorialTarget | undefined): Rect | null {
  const [rect, setRect] = useState<Rect | null>(null);
  useEffect(() => {
    const update = () =>
      setRect((current) => {
        const next = measure(target);
        return sameRect(current, next) ? current : next;
      });
    update();
    const timer = setInterval(update, MEASURE_INTERVAL_MS);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [target]);
  return rect;
}

const overlapArea = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

/**
 * Tries the bubble above and below the target, centred on it or against either
 * edge, and keeps the spot that covers the least of the target and then of the
 * field, under the site header.
 */
const bubblePlacement = (
  rect: Rect | null,
  field: Rect | null,
  height: number,
  gap: number,
): React.CSSProperties => {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = Math.min(BUBBLE_MAX_WIDTH, viewportWidth - EDGE * 2);
  const clampTop = (top: number) =>
    Math.min(Math.max(top, HEADER_HEIGHT), viewportHeight - height - EDGE);
  const clampLeft = (left: number) =>
    Math.min(Math.max(left, EDGE), viewportWidth - width - EDGE);
  if (!rect) {
    return {
      top: clampTop((viewportHeight - height) / 2),
      left: clampLeft((viewportWidth - width) / 2),
    };
  }
  const tops = [rect.top + rect.height + gap, rect.top - gap - height].map(clampTop);
  const lefts = [rect.left + rect.width / 2 - width / 2, EDGE, viewportWidth].map(clampLeft);
  const candidates = tops.flatMap((top) =>
    lefts.map((left) => ({ top, left, width, height })),
  );
  const cost = (bubble: Rect) =>
    overlapArea(bubble, rect) * viewportWidth * viewportHeight +
    (field ? overlapArea(bubble, field) : 0);
  const best = candidates.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  return { top: best.top, left: best.left };
};

export function TutorialCoach({
  title,
  text,
  stepLabel,
  target,
  isAction,
  autoplaying,
  minimized,
  labels,
  onNext,
  onBack,
  onMinimize,
  onExpand,
}: TutorialCoachProps) {
  const rect = useTargetRect(target);
  const fieldRect = useTargetRect(FIELD_TARGET);
  const bubbleRef = useRef<HTMLElement>(null);
  const [bubbleHeight, setBubbleHeight] = useState(0);

  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (!bubble) return;
    const update = () => setBubbleHeight(bubble.offsetHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bubble);
    return () => observer.disconnect();
  }, [minimized]);

  const outline = rect ? (
    <div
      className={`${styles.outline} ${isAction ? styles.actionOutline : ''}`}
      style={{
        top: rect.top - 6,
        left: rect.left - 6,
        width: rect.width + 12,
        height: rect.height + 12,
      }}
      aria-hidden="true"
    />
  ) : null;

  const pointsAtCard = Boolean(rect && isAction && target?.kind === 'card');
  const pointer =
    rect && pointsAtCard ? (
      <div
        className={styles.pointer}
        style={{ top: rect.top - 34, left: rect.left + rect.width / 2 - 12 }}
        aria-hidden="true"
      >
        ▼
      </div>
    ) : null;

  if (minimized) {
    return (
      <div className={styles.layer}>
        {outline}
        {pointer}
        <button
          type="button"
          className={styles.expandButton}
          onClick={onExpand}
          aria-label={labels.expand}
          title={labels.expand}
        >
          ♠
        </button>
      </div>
    );
  }

  return (
    <div className={styles.layer}>
      {outline}
      {pointer}
      <section
        ref={bubbleRef}
        className={`${styles.bubble} ${isAction ? styles.actionBubble : ''}`}
        style={typeof window === 'undefined' ? undefined : bubblePlacement(
                rect,
                target?.kind === 'field' ? null : fieldRect,
                bubbleHeight,
                pointsAtCard ? POINTER_GAP : BUBBLE_GAP,
              )}
        aria-live="polite"
        aria-label={title}
      >
        <header className={styles.header}>
          <span className={styles.badge} aria-hidden="true">
            ♠
          </span>
          <span className={styles.title}>{title}</span>
          <span className={styles.stepLabel}>{stepLabel}</span>
          <button
            type="button"
            className={styles.minimizeButton}
            onClick={onMinimize}
            aria-label={labels.minimize}
            title={labels.minimize}
          >
            –
          </button>
        </header>
        <p className={styles.text}>{text}</p>
        <footer className={styles.footer}>
          {onBack && (
            <button type="button" className={styles.backButton} onClick={onBack}>
              {labels.back}
            </button>
          )}
          {autoplaying ? null : isAction ? (
            <span className={styles.hint}>{labels.actionHint}</span>
          ) : (
            <button type="button" className={styles.nextButton} onClick={onNext}>
              {labels.next}
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}
