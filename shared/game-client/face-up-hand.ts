import type { SeatId } from '@meitra/contracts/ids';

export const EMPTY_HAND: string[] = [];

/**
 * 卓で表向きに出す、ある席の手札の中身。観戦者には spectatorHands のその席、
 * 席に座っている人には自分の席の ownHand だけを返す。他人の席は undefined（裏向き）。
 */
export function faceUpHandForSeat({
  seatId,
  viewerSeatId,
  isSpectator,
  ownHand,
  spectatorHands,
}: {
  seatId: string | null | undefined;
  viewerSeatId: string | null | undefined;
  isSpectator: boolean;
  ownHand: string[];
  spectatorHands: Partial<Record<SeatId, string[]>>;
}): string[] | undefined {
  if (!seatId) return undefined;
  if (isSpectator) return spectatorHands[seatId as SeatId];
  return seatId === viewerSeatId ? ownHand : undefined;
}
