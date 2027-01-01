export type CardDropAction = 'play' | 'negri';

/** How far up a card must be dragged to be played. */
export const PLAY_DROP_THRESHOLD_PX = 80;

export interface DropTargetRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * How far around a Negri area a release still counts. Nothing is added below
 * it, on the hand's side, or over the field: a Negri cannot be taken back.
 */
const NEGRI_TARGET_SLOP_PX = 20;

/** A release this close to a Negri area plays nothing: it was a near miss. */
const NEGRI_NEAR_MISS_PX = 44;

/** How far a card must be lifted before its raised position, not just the finger, counts. */
const RAISED_CARD_MIN_LIFT_PX = 30;

const hasArea = (rect: DropTargetRect) => rect.width > 0 && rect.height > 0;

/** A rect with no area, such as an element that is not laid out, never contains a point. */
export const isPointInRect = (
  point: { x: number; y: number },
  rect: DropTargetRect | null | undefined,
): boolean =>
  rect != null &&
  point.x >= rect.left &&
  point.x < rect.left + rect.width &&
  point.y >= rect.top &&
  point.y < rect.top + rect.height;

const isNear = (
  point: { x: number; y: number },
  rect: DropTargetRect,
  around: number,
  below: number,
) =>
  hasArea(rect) &&
  isPointInRect(point, {
    left: rect.left - around,
    top: rect.top - around,
    width: rect.width + around * 2,
    height: rect.height + around + below,
  });

/**
 * What releasing a held hand card does in pro mode. The Negri is placed by
 * letting go over its area above the player's own seat, where it stays
 * afterwards; a card lifted far enough above the hand is played. While a Negri
 * can still be placed, a card dropped close to that area, or short of the field,
 * was probably on its way there, so it goes back to the hand.
 */
export const classifyCardDrop = ({
  deltaY,
  pointer,
  negriAreas,
  field,
  raisedBy = 0,
}: {
  deltaY: number;
  pointer: { x: number; y: number } | null;
  /** Where the Negri goes, or null while none can be placed. */
  negriAreas: readonly DropTargetRect[] | null;
  /** Where cards are played. */
  field: DropTargetRect | null;
  /** How far above the finger the held card is drawn. */
  raisedBy?: number;
}): CardDropAction | null => {
  if (negriAreas?.some(hasArea) && pointer) {
    const raised = { x: pointer.x, y: pointer.y - raisedBy };
    const points = deltaY <= -RAISED_CARD_MIN_LIFT_PX ? [pointer, raised] : [pointer];
    const slop = points.some((point) => isPointInRect(point, field))
      ? 0
      : NEGRI_TARGET_SLOP_PX;
    if (negriAreas.some((area) => points.some((point) => isNear(point, area, slop, 0)))) {
      return 'negri';
    }

    const nearMiss = negriAreas.some((area) =>
      [pointer, raised].some((point) =>
        isNear(point, area, NEGRI_NEAR_MISS_PX, NEGRI_NEAR_MISS_PX),
      ),
    );
    // On the side away from the Negri, a long lift is meant as a play even where
    // a tall screen leaves a wide gap between the hand and the field.
    const shortOfField =
      field !== null &&
      hasArea(field) &&
      raised.y > field.top + field.height &&
      (pointer.x < field.left + field.width / 2 || deltaY > -PLAY_DROP_THRESHOLD_PX * 2);
    if (nearMiss || shortOfField) return null;
  }
  return deltaY <= -PLAY_DROP_THRESHOLD_PX ? 'play' : null;
};
