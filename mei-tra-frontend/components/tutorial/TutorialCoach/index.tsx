'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  tutorialBubblePosition,
  tutorialSeatId,
  unionRect,
  pointAtHandCard,
  type TutorialRect,
  type TutorialTarget,
} from '@meitra/game-client/tutorial';
import { SuitMarks } from '@/components/game/SuitMarks';
import styles from './index.module.scss';

type Rect = TutorialRect;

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
  };
  onNext: () => void;
  /** Absent on the first step. */
  onBack?: () => void;
  onMinimize: () => void;
}

const BUBBLE_GAP = 14;
/** Leaves room for the pointer drawn above a card. */
const POINTER_GAP = 44;
const EDGE = 12;
/** Keeps the bubble off the site header. */
const HEADER_HEIGHT = 76;
const MEASURE_INTERVAL_MS = 200;
const FIELD_TARGET: TutorialTarget = { kind: 'field' };
const HAND_TARGET: TutorialTarget = { kind: 'hand' };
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
    case 'takenCount':
      return '[data-game-area="taken-count"]';
    case 'blow':
      return '[data-game-area="blow-controls"]';
    case 'field':
      return '[data-game-area="field"]';
    case 'baseSuit':
      return '[data-game-area="base-suit"]';
    case 'negri':
      return '[data-game-area="negri"]';
    case 'score':
      // The scores box stretches across the header, so outline only what is drawn in it.
      return '[data-game-area="scores"] [data-score-part]';
    case 'settlement':
      return '[data-game-area="round-result"]';
  }
};

/** The box around every element the target names, in viewport pixels. */
const measureAll = (selector: string): Rect[] =>
  Array.from(document.querySelectorAll(selector))
    .map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0);

const measure = (target: TutorialTarget | undefined): Rect | null => {
  if (!target) return null;
  const rect = unionRect(measureAll(selectorFor(target)));
  return rect && target.kind === 'card'
    ? pointAtHandCard(rect, measureAll(selectorFor({ kind: 'hand' })))
    : rect;
};

/** The score bar while it sticks to the top of the window and covers what scrolls under it. */
const stickyScoreBar = (): Element | null => {
  const bar = document.querySelector('[data-game-area="score-bar"]');
  return bar && getComputedStyle(bar).position === 'sticky' ? bar : null;
};

/**
 * Scrolls the target into view when part of it is outside the window or under
 * the score bar. Returns false while the target is not on the page yet. The
 * scroll is instant, so the bubble is placed from where the target ends up.
 */
const reveal = (target: TutorialTarget): boolean => {
  const elements = Array.from(document.querySelectorAll(selectorFor(target))).filter(
    (element) => element.getBoundingClientRect().height > 0,
  );
  if (elements.length === 0) return false;
  const bar = stickyScoreBar();
  const staysInWindow = getComputedStyle(elements[0]).position === 'fixed';
  if (staysInWindow || bar?.contains(elements[0])) return true;

  const hiddenAbove = () => {
    const top = Math.min(...elements.map((element) => element.getBoundingClientRect().top));
    return (bar ? bar.getBoundingClientRect().bottom : HEADER_HEIGHT) - top;
  };
  const bottom = Math.max(...elements.map((element) => element.getBoundingClientRect().bottom));
  if (hiddenAbove() <= 0 && bottom <= window.innerHeight - EDGE) return true;

  elements[Math.floor(elements.length / 2)].scrollIntoView({
    block: 'center',
    inline: 'nearest',
    behavior: 'instant',
  });
  // A target too tall to center under the bar keeps its top in view.
  if (bar && hiddenAbove() > 0) {
    window.scrollBy({ top: -hiddenAbove(), behavior: 'instant' });
  }
  return true;
};

const sameRect = (a: Rect | null, b: Rect | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    Math.round(a.top) === Math.round(b.top) &&
    Math.round(a.left) === Math.round(b.left) &&
    Math.round(a.width) === Math.round(b.width) &&
    Math.round(a.height) === Math.round(b.height) &&
    Math.round(a.pointerX ?? 0) === Math.round(b.pointerX ?? 0));

// Measured before every paint, so the bubble never uses a box from the
// previous step: the target changes with the step, and the field can vanish
// while its target stays the same. Cards slide in and panels open after the
// step changes, so the target is measured again on a short interval as well.
function useTargetRect(target: TutorialTarget | undefined): {
  rect: Rect | null;
  /** False on the first render for a new target, before it has been measured. */
  measured: boolean;
} {
  const [state, setState] = useState<{ target: TutorialTarget | undefined; rect: Rect | null }>({
    target: undefined,
    rect: null,
  });
  const update = useCallback(
    () =>
      setState((current) => {
        const next = measure(target);
        return current.target === target && sameRect(current.rect, next)
          ? current
          : { target, rect: next };
      }),
    [target],
  );
  useLayoutEffect(update);
  useEffect(() => {
    const timer = setInterval(update, MEASURE_INTERVAL_MS);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [update]);
  return { rect: state.rect, measured: state.target === target };
}

const bubblePlacement = (
  rect: Rect | null,
  field: Rect | null,
  avoid: Rect | null,
  hand: Rect | null,
  height: number,
  gap: number,
): React.CSSProperties =>
  tutorialBubblePosition({
    target: rect,
    field,
    avoid,
    obstacles: [...measureAll('[data-seat-id]'), ...(hand ? [hand] : [])],
    viewport: { width: window.innerWidth, height: window.innerHeight },
    bubble: { width: Math.min(BUBBLE_MAX_WIDTH, window.innerWidth - EDGE * 2), height },
    gap,
    topInset: HEADER_HEIGHT,
    edge: EDGE,
  });

/**
 * Returns the value from when `pin` turned on, and follows `value` again once it
 * turns off. A new `key` takes the current value.
 */
function usePinned<T>(pin: boolean, value: T, key: unknown): T {
  const [held, setHeld] = useState<{ value: T; key: unknown } | null>(null);
  if (!pin) {
    if (held) setHeld(null);
    return value;
  }
  if (!held || held.key !== key) {
    setHeld({ value, key });
    return value;
  }
  return held.value;
}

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
}: TutorialCoachProps) {
  // Runs before the target is measured below. Each target is revealed once, so
  // the player can still scroll away from it.
  const revealedRef = useRef<{ target: TutorialTarget; stepLabel: string } | null>(null);
  useLayoutEffect(() => {
    if (
      !target ||
      (revealedRef.current?.target === target && revealedRef.current.stepLabel === stepLabel)
    ) {
      return;
    }
    if (reveal(target)) revealedRef.current = { target, stepLabel };
  });
  const { rect, measured } = useTargetRect(target);
  const { rect: fieldRect } = useTargetRect(FIELD_TARGET);
  const { rect: handRect } = useTargetRect(HAND_TARGET);
  const bubbleRef = useRef<HTMLElement>(null);
  const [bubbleHeight, setBubbleHeight] = useState(0);
  // The server has no viewport to place the bubble in. The first browser render
  // leaves the place out as well, because React keeps the server's style when
  // the two differ. This runs before the first paint.
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => setMounted(true), []);

  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (!bubble) return;
    const update = () => setBubbleHeight(bubble.offsetHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bubble);
    return () => observer.disconnect();
  }, [minimized]);

  // The observer reports a new step's text after paint, which places the bubble
  // with the previous step's height for one frame.
  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (bubble) setBubbleHeight(bubble.offsetHeight);
  }, [title, text, stepLabel, isAction, autoplaying, onBack]);

  const pointsAtCard = Boolean(rect && isAction && target?.kind === 'card');
  // Cards land on the field while the table plays, so the bubble stays where it
  // started instead of following the field as it grows.
  const placement = usePinned(
    mounted && autoplaying && measured,
    !mounted
      ? undefined
      : bubblePlacement(
          rect,
          target?.kind === 'field' ? null : fieldRect,
          autoplaying ? handRect : null,
          handRect,
          bubbleHeight,
          pointsAtCard ? POINTER_GAP : BUBBLE_GAP,
        ),
    `${stepLabel}:${bubbleHeight}`,
  );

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

  const pointer =
    rect && pointsAtCard ? (
      <div
        className={styles.pointer}
        style={{ top: rect.top - 34, left: (rect.pointerX ?? rect.left + rect.width / 2) - 12 }}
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
        style={placement}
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
        <p className={styles.text}>
          <SuitMarks>{text}</SuitMarks>
        </p>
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
