export type CardDropAction = 'play' | 'negri';
const PLAY_DROP_THRESHOLD_PX = 80;

export interface DropTargetRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * How far around the Negri frame a release still counts: enough to bring the
 * 32px frame up to a comfortable touch target, and no more, because cards lifted
 * from the right of the hand pass here on their way to the field and a Negri
 * cannot be taken back. Nothing is added below it, where the hand starts.
 */
const NEGRI_TARGET_SLOP_PX = 8;

/** The area that takes the Negri, given the rect its frame is drawn in. */
export const negriDropRect = (frame: DropTargetRect): DropTargetRect | null =>
  frame.width > 0 && frame.height > 0
    ? {
        left: frame.left - NEGRI_TARGET_SLOP_PX,
        top: frame.top - NEGRI_TARGET_SLOP_PX,
        width: frame.width + NEGRI_TARGET_SLOP_PX * 2,
        height: frame.height + NEGRI_TARGET_SLOP_PX,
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
 * letting go over its frame above the hand, where it stays afterwards; a card
 * lifted far enough above the hand is played.
 */
export const classifyCardDrop = ({
  deltaY,
  overNegriTarget,
}: {
  deltaY: number;
  overNegriTarget: boolean;
}): CardDropAction | null => {
  if (overNegriTarget) return 'negri';
  if (deltaY <= -PLAY_DROP_THRESHOLD_PX) return 'play';
  return null;
};
