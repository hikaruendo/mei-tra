import type { RoomContract } from '@meitra/contracts/room';

/** 同じ部屋の対局IDを照合する。nullは復元用情報を持たない通知。 */
export function resolveWaitingRoomSync(
  room: Pick<RoomContract, 'id' | 'status'>,
  latestMatchId: string | null | undefined,
  current?: { roomId: string; matchId?: string } | null,
): 'apply' | 'ignore' | null {
  if (room.status !== 'waiting' && room.status !== 'ready') return null;
  if (latestMatchId === undefined) return null;
  return current?.roomId === room.id && current.matchId && current.matchId !== latestMatchId
    ? 'ignore'
    : 'apply';
}
