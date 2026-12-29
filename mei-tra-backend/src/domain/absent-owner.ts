import type { SeatId } from '../types/identity.types';
import type { RoomPlayer } from '../types/room.types';

/**
 * A seat's owner is the person playing it, or the person COM is holding it
 * for. COM holds a seat by carrying its owner's identity: a COM seat with a
 * userId belongs to someone who left and can take it back by rejoining. A COM
 * seat without one is free for anybody. `isSeatOpenToAnyone` says when a held
 * seat may also go to somebody else.
 */
export type SeatOwner = Pick<
  RoomPlayer,
  'userId' | 'isAuthenticated' | 'participantKey'
>;

interface OwnedSeat {
  seatId: SeatId;
  isCOM?: boolean;
  userId?: string | null;
}

export function ownsSeat(player: Omit<OwnedSeat, 'seatId'>): boolean {
  return !player.isCOM || Boolean(player.userId);
}

export function holdSeatFor(comSeat: SeatOwner, owner: SeatOwner): void {
  comSeat.userId = owner.userId;
  comSeat.isAuthenticated = owner.isAuthenticated;
  comSeat.participantKey = owner.participantKey;
}

/**
 * The last person to leave a game in progress keeps their seat, so the game
 * waits for them instead of being deleted or played out by COM.
 */
export function isLastPersonAtTable(
  players: readonly OwnedSeat[],
  seatId: SeatId,
): boolean {
  return players.every((player) => player.isCOM || player.seatId === seatId);
}

/** Null means no connection was seen since the backend started. */
type SeatConnection = (seatId: SeatId) => { socketId: string } | null;

/** The player dropped, and COM has not taken over yet. */
function isWaitingForReturn(
  seatId: SeatId,
  connectionOf: SeatConnection,
): boolean {
  const connection = connectionOf(seatId);
  return connection !== null && !connection.socketId;
}

/**
 * While people are still playing, a seat COM took over goes to whoever comes
 * first, its owner included. A game nobody is playing is kept for its owners;
 * someone without a connection is not playing.
 */
export function isSeatOpenToAnyone(
  seat: Omit<OwnedSeat, 'seatId'>,
  players: readonly OwnedSeat[],
  connectionOf: SeatConnection,
): boolean {
  return (
    seat.isCOM === true &&
    (!seat.userId ||
      players.some(
        (player) => !player.isCOM && connectionOf(player.seatId)?.socketId,
      ))
  );
}

/**
 * Which seats of a game in progress offer "join", by who may press it: null is
 * anyone, a userId is that person only. Joining is also offered on a seat that
 * still waits for its player, so that the refusal can explain the wait.
 */
export function joinSeatOwnerIds(
  players: readonly OwnedSeat[],
  connectionOf: SeatConnection,
): (string | null)[] {
  return players
    .filter(
      (player) =>
        player.isCOM || isWaitingForReturn(player.seatId, connectionOf),
    )
    .map((player) =>
      !player.isCOM || isSeatOpenToAnyone(player, players, connectionOf)
        ? null
        : (player.userId ?? null),
    );
}

/** True when the only way in is a seat that still waits for its player. */
export function isOnlyWaitingForReturn(
  players: readonly OwnedSeat[],
  connectionOf: SeatConnection,
): boolean {
  return (
    !players.some((player) =>
      isSeatOpenToAnyone(player, players, connectionOf),
    ) &&
    players.some(
      (player) =>
        !player.isCOM && isWaitingForReturn(player.seatId, connectionOf),
    )
  );
}

/**
 * A game someone left keeps going only while a person is playing it. When
 * every seat owner has gone, COM waits for one of them to come back instead of
 * finishing the game alone.
 */
export function isWaitingForAbsentOwner(
  players: readonly OwnedSeat[],
  isConnected: (seatId: SeatId) => boolean,
): boolean {
  const someoneOwnsASeat = players.some(ownsSeat);
  const someoneIsPlaying = players.some(
    (player) => !player.isCOM && isConnected(player.seatId),
  );
  return someoneOwnsASeat && !someoneIsPlaying;
}
