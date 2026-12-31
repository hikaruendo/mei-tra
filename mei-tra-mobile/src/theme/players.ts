export const PLAYER_SEAT_WIDTH = 110;

export function isCompactBoard(width: number, height: number): boolean {
  return width < 360 || height < 700;
}

/** 全席の画像を同じ寸法に揃え、狭い画面では場と手札の余白を確保する。 */
export function playerAvatarSize(width: number, height: number): number {
  return isCompactBoard(width, height) ? 48 : 56;
}
