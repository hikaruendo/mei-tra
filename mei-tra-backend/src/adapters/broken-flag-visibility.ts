import type { SeatId } from '../types/identity.types';
import type { TransportPlayer } from './player-adapters';

/**
 * hasBroken / hasRequiredBroken describe the cards in a hand, so only the
 * person in that seat may receive them.
 */
type FlaggedPlayer = Pick<
  TransportPlayer,
  'seatId' | 'userId' | 'isCOM' | 'hasBroken' | 'hasRequiredBroken'
>;

type RosterPayload = {
  players?: FlaggedPlayer[];
  room?: { players?: FlaggedPlayer[] };
};

// Arrays of plain values and sparse rosters pass through here too.
const isFlagged = (player?: FlaggedPlayer | null): boolean =>
  Boolean(player?.hasBroken || player?.hasRequiredBroken);

function hideFlags<T extends FlaggedPlayer>(
  players: T[],
  isViewer: (player: T) => boolean,
): T[] {
  return players.map((player) =>
    isFlagged(player) && !isViewer(player)
      ? { ...player, hasBroken: false, hasRequiredBroken: false }
      : player,
  );
}

/** For a snapshot built for one seat, or for a spectator with `null`. */
export function hideBrokenFlagsExceptSeat<T extends FlaggedPlayer>(
  players: T[],
  viewerSeatId: SeatId | null,
): T[] {
  return hideFlags(players, (player) => player.seatId === viewerSeatId);
}

function rostersOf(payload: unknown): FlaggedPlayer[][] {
  if (Array.isArray(payload)) {
    return [payload as FlaggedPlayer[]];
  }
  if (!payload || typeof payload !== 'object') {
    return [];
  }
  const { players, room } = payload as RosterPayload;
  return [players, room?.players].filter((roster): roster is FlaggedPlayer[] =>
    Array.isArray(roster),
  );
}

function flaggedPlayersIn(payload: unknown): FlaggedPlayer[] {
  return rostersOf(payload).flat().filter(isFlagged);
}

/** The seated people whose own flags are in this payload. */
export function flaggedUserIdsIn(payload: unknown): string[] {
  return [
    ...new Set(
      flaggedPlayersIn(payload).flatMap((player) =>
        player.userId && !player.isCOM ? [player.userId] : [],
      ),
    ),
  ];
}

export function hasBrokenFlags(payload: unknown): boolean {
  return flaggedPlayersIn(payload).length > 0;
}

/**
 * Copies a payload that carries a roster (an array of players, `players`, or
 * `room.players`) for one viewer. Without a viewer every flag is hidden.
 */
export function hideOthersBrokenFlags<T>(payload: T, viewerUserId?: string): T {
  if (!hasBrokenFlags(payload)) {
    return payload;
  }
  const hide = (players: FlaggedPlayer[]) =>
    hideFlags(
      players,
      (player) =>
        !player.isCOM &&
        viewerUserId !== undefined &&
        player.userId === viewerUserId,
    );
  if (Array.isArray(payload)) {
    return hide(payload as FlaggedPlayer[]) as T;
  }
  const { players, room } = payload as RosterPayload;
  return {
    ...payload,
    ...(players ? { players: hide(players) } : {}),
    ...(room?.players
      ? { room: { ...room, players: hide(room.players) } }
      : {}),
  };
}
