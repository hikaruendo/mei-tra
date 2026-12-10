import { DEFAULT_POINTS_TO_WIN, isPointsToWin } from '@meitra/contracts/room';

export function defaultPointsToWin(value: unknown, isGuest = false): number {
  return !isGuest && isPointsToWin(value) ? value : DEFAULT_POINTS_TO_WIN;
}

/** 入力は整数の表記だけ受け付け、空欄・小数・指数表記を変換しない。 */
export function parsePointsToWinInput(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const points = Number(value);
  return isPointsToWin(points) ? points : null;
}
