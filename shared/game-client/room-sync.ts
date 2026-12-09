import type { RoomStatusContract } from '@meitra/contracts/room';

/** 最新の対局IDで待機室への復帰と、次の対局へ届いた遅延通知を区別する。 */
export function resolveWaitingRoomSync(
  status: RoomStatusContract,
  latestMatchId: string | null | undefined,
  currentMatchId: string | null | undefined,
): 'apply' | 'ignore' | null {
  if (status !== 'waiting' && status !== 'ready') return null;
  if (latestMatchId === undefined) return null;
  return currentMatchId && currentMatchId !== latestMatchId ? 'ignore' : 'apply';
}
