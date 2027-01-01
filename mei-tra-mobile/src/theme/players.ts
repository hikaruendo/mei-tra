export const PLAYER_SEAT_WIDTH = 110;

/** 全席の画像を同じ寸法に揃え、狭い画面では場と手札の余白を確保する。 */
export function playerAvatarSize(width: number, height: number): number {
  return width < 360 || height < 700 ? 48 : 56;
}
