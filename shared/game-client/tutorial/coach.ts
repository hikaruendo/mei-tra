import { TUTORIAL_STEPS } from './script';

export interface TutorialRect {
  top: number;
  left: number;
  width: number;
  height: number;
  /** Where the pointer above a card goes, when it differs from the box's centre. */
  pointerX?: number;
}

export interface TutorialBubbleLayout {
  /** The highlighted element, or null when the step points at nothing. */
  target: TutorialRect | null;
  /** The table's field, which the bubble avoids covering when it can. */
  field: TutorialRect | null;
  /** Kept clear ahead of the field, such as the hand while cards are played for the player. */
  avoid?: TutorialRect | null;
  /** Kept clear like the field, such as the players' seats. */
  obstacles?: TutorialRect[];
  viewport: { width: number; height: number };
  bubble: { width: number; height: number };
  /** Space between the target and the bubble. */
  gap: number;
  /** The bubble stays below this line, under the app's header. */
  topInset: number;
  edge: number;
}

/** The smallest box around all the given boxes. */
export function unionRect(rects: TutorialRect[]): TutorialRect | null {
  if (rects.length === 0) return null;
  const top = Math.min(...rects.map((rect) => rect.top));
  const left = Math.min(...rects.map((rect) => rect.left));
  const bottom = Math.max(...rects.map((rect) => rect.top + rect.height));
  const right = Math.max(...rects.map((rect) => rect.left + rect.width));
  return { top, left, width: right - left, height: bottom - top };
}

/**
 * Puts the pointer over the part of a hand card that shows. Each card in the
 * fan lies under the card to its right, so the centre of the whole card can be
 * on its neighbour; the strip up to the next card's left edge is always its own.
 */
export function pointAtHandCard(card: TutorialRect, hand: TutorialRect[]): TutorialRect {
  const nextLeft = Math.min(
    ...hand.map((other) => other.left).filter((left) => left > card.left + 1),
  );
  const right = Math.min(nextLeft, card.left + card.width);
  return { ...card, pointerX: (card.left + right) / 2 };
}

const overlapArea = (a: TutorialRect, b: TutorialRect) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

/**
 * Tries the bubble above, below and beside the target, lined up with it or just
 * past one of the `obstacles`. Keeps the spot that covers the least of the
 * target, then of `avoid`, then of the field and `obstacles`, and among equal
 * spots the one nearest the target.
 */
export function tutorialBubblePosition({
  target,
  field,
  avoid = null,
  obstacles = [],
  viewport,
  bubble,
  gap,
  topInset,
  edge,
}: TutorialBubbleLayout): { top: number; left: number } {
  const clampTop = (top: number) =>
    Math.min(Math.max(top, topInset), viewport.height - bubble.height - edge);
  const clampLeft = (left: number) =>
    Math.min(Math.max(left, edge), viewport.width - bubble.width - edge);
  if (!target) {
    return {
      top: clampTop((viewport.height - bubble.height) / 2),
      left: clampLeft((viewport.width - bubble.width) / 2),
    };
  }
  const right = target.left + target.width;
  const tops = [
    target.top + target.height + gap,
    target.top - gap - bubble.height,
    target.top + target.height / 2 - bubble.height / 2,
  ].map(clampTop);
  const lefts = [
    target.left + target.width / 2 - bubble.width / 2,
    target.left,
    right - bubble.width,
    target.left - gap - bubble.width,
    right + gap,
    ...obstacles.flatMap((obstacle) => [
      obstacle.left - gap - bubble.width,
      obstacle.left + obstacle.width + gap,
    ]),
  ].map(clampLeft);
  const candidates = tops
    .flatMap((top) => lefts.map((left) => ({ top, left })))
    .map((spot) => ({ ...spot, width: bubble.width, height: bubble.height }));
  const area = viewport.width * viewport.height;
  const cost = (spot: TutorialRect) =>
    overlapArea(spot, target) * area * area +
    (avoid ? overlapArea(spot, avoid) * area : 0) +
    (field ? overlapArea(spot, field) : 0) +
    obstacles.reduce((sum, obstacle) => sum + overlapArea(spot, obstacle), 0);
  const centreX = target.left + target.width / 2;
  const centreY = target.top + target.height / 2;
  const distance = (spot: TutorialRect) =>
    Math.hypot(spot.left + spot.width / 2 - centreX, spot.top + spot.height / 2 - centreY);
  const best = candidates
    .map((spot) => ({ spot, cost: cost(spot), distance: distance(spot) }))
    .reduce((a, b) =>
      b.cost < a.cost || (b.cost === a.cost && b.distance < a.distance) ? b : a,
    );
  return { top: best.spot.top, left: best.spot.left };
}

const PLAY_DELAY_MS = 650;
const FAST_PLAY_DELAY_MS = 380;
const COLLECT_DELAY_MS = 900;
/** Steps that play out more than this many events run at the fast pace. */
const FAST_AUTOPLAY_MIN_EVENTS = 5;

/** How long the table waits before it applies the next autoplay event. */
export function tutorialAutoplayDelay(stepIndex: number, autoplayed: number): number {
  const autoplay = TUTORIAL_STEPS[stepIndex]?.autoplay ?? [];
  if (autoplay[autoplayed]?.type === 'collect') return COLLECT_DELAY_MS;
  return autoplay.length > FAST_AUTOPLAY_MIN_EVENTS ? FAST_PLAY_DELAY_MS : PLAY_DELAY_MS;
}

/** Fills `{name}` placeholders in tutorial copy. */
export const fillTutorialText = (
  template: string,
  values: Record<string, string | number>,
): string =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.split(`{${key}}`).join(String(value)),
    template,
  );
