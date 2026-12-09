/** 原画の縦横比2:3と角丸に揃える。 */
export const CARD_ASPECT = 3 / 2;
export const CARD_RADIUS_RATIO = 15 / 210;
export type CardSize = 'hand' | 'field' | 'seat';

export const CARD_BASE_WIDTHS: Record<CardSize, number> = {
  hand: 82,
  field: 80,
  seat: 30,
};

export const CARD_SCALES = { normal: 1, large: 1.1, xlarge: 1.2 } as const;
export const CARD_STACK_OVERLAP = 0.45;
export const cardHeight = (width: number): number => width * CARD_ASPECT;
export const cardRadius = (width: number): number =>
  Math.max(4, Math.round(width * CARD_RADIUS_RATIO));
export const cardStackMargin = (width: number): number =>
  -Math.round(width * CARD_STACK_OVERLAP);

export const HAND_FAN_ROTATION_DEG = 15;
export const HAND_FAN_SELECTED_LIFT = 28;
export const HAND_FAN_SPREAD_LIFT = 10;
export const HAND_FAN_HORIZONTAL_PADDING = 10;

/** 場の札は席の向きを表す十字配置。札の拡大率にオフセットも揃える。 */
export const fieldCardOffsets = (width: number) => ({
  bottom: { x: 0, y: width * 0.45 },
  top: { x: 0, y: -width * 0.45 },
  left: { x: -width * 0.82, y: 0 },
  right: { x: width * 0.82, y: 0 },
});

export const fieldCrossHeight = (width: number): number =>
  cardHeight(width) + 2 * fieldCardOffsets(width).bottom.y;

export const MINI_CARD_DIMENSIONS = {
  small: { width: 22, height: 28 },
  large: { width: 32, height: 42 },
} as const;
