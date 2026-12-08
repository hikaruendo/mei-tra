import type { RoomId, SeatId, SocketId, UserId } from '@contracts/ids';
import { asRoomId, asSeatId, asSocketId, asUserId } from '@contracts/ids';

export type { RoomId, SeatId, SocketId, UserId };
export { asRoomId, asSeatId, asSocketId, asUserId };

declare const matchIdBrand: unique symbol;

/** Identifies any match, including COM games, from start to completion. */
export type MatchId = string & {
  readonly [matchIdBrand]: 'MatchId';
};

export const asMatchId = (value: string): MatchId => value as MatchId;

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
