export type CardDropAction = 'play' | 'negri';
const PLAY_DROP_THRESHOLD_PX = 80;

export interface DropTargetRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * How far around the Negri area a release still counts. Nothing is added below
 * it, on the hand's side: a Negri cannot be taken back.
 */
const NEGRI_TARGET_SLOP_PX = 20;

/** A release this close to the Negri target plays nothing: it was a near miss. */
const NEGRI_NEAR_MISS_PX = 24;

/** How far a card must be lifted before its raised position, not just the finger, counts. */
const RAISED_CARD_MIN_LIFT_PX = 30;

const hasArea = (rect: DropTargetRect) => rect.width > 0 && rect.height > 0;

/** The area that takes the Negri, given the rect it is drawn in. */
export const negriDropRect = (area: DropTargetRect): DropTargetRect | null =>
  hasArea(area)
    ? {
        left: area.left - NEGRI_TARGET_SLOP_PX,
        top: area.top - NEGRI_TARGET_SLOP_PX,
        width: area.width + NEGRI_TARGET_SLOP_PX * 2,
        height: area.height + NEGRI_TARGET_SLOP_PX,
      }
    : null;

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

/**
 * What releasing a held hand card does in pro mode. The Negri is placed by
 * letting go over its area above the player's own seat, where it stays
 * afterwards; a card lifted far enough above the hand is played. While a Negri
 * can still be placed, a play also has to reach the field, so a card dropped on
 * its way to the Negri area goes back to the hand.
 */
export const classifyCardDrop = ({
  deltaY,
  pointer,
  negriArea,
  field,
  raisedBy = 0,
}: {
  deltaY: number;
  pointer: { x: number; y: number } | null;
  /** Where the Negri goes, or null while none can be placed. */
  negriArea: DropTargetRect | null;
  /** Where cards are played. */
  field: DropTargetRect | null;
  /** How far above the finger the held card is drawn. */
  raisedBy?: number;
}): CardDropAction | null => {
  const negriRect = negriArea && negriDropRect(negriArea);
  if (negriRect && pointer) {
    const raised = { x: pointer.x, y: pointer.y - raisedBy };
    const overNegri =
      isPointInRect(pointer, negriRect) ||
      (deltaY <= -RAISED_CARD_MIN_LIFT_PX && isPointInRect(raised, negriRect));
    if (overNegri) return 'negri';

    const around = {
      left: negriRect.left - NEGRI_NEAR_MISS_PX,
      top: negriRect.top - NEGRI_NEAR_MISS_PX,
      width: negriRect.width + NEGRI_NEAR_MISS_PX * 2,
      height: negriRect.height + NEGRI_NEAR_MISS_PX * 2,
    };
    const nearMiss = isPointInRect(pointer, around) || isPointInRect(raised, around);
    const belowField =
      field !== null && hasArea(field) && raised.y > field.top + field.height;
    if (nearMiss || belowField) return null;
  }
  return deltaY <= -PLAY_DROP_THRESHOLD_PX ? 'play' : null;
};
