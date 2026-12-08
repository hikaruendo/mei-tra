import type { SeatId } from '../types/identity.types';

interface HostCandidate {
  seatId: SeatId;
  isCOM?: boolean;
}

/**
 * Round results only advance when the host confirms them, so the host has to
 * be a seated human who can press that button. A human with a live socket is
 * preferred; one mid-reconnect still beats COM. Returns null when only COM
 * seats remain.
 */
export function electHost(
  candidates: readonly HostCandidate[],
  isConnected: (seatId: SeatId) => boolean,
): SeatId | null {
  const humans = candidates.filter((candidate) => !candidate.isCOM);
  const elected =
    humans.find((candidate) => isConnected(candidate.seatId)) ?? humans[0];
  return elected?.seatId ?? null;
}

export function isHostSeatPlayedByCom(room: {
  hostSeatId: SeatId;
  players: readonly HostCandidate[];
}): boolean {
  return !room.players.some(
    (player) => player.seatId === room.hostSeatId && !player.isCOM,
  );
}

/** All roster transitions use the same host election and derived flags. */
export function reconcileRoomHost(
  room: {
    hostSeatId: SeatId;
    players: (HostCandidate & { isHost: boolean })[];
  },
  isConnected: (seatId: SeatId) => boolean,
): void {
  const current = room.players.find(
    (player) => player.seatId === room.hostSeatId,
  );
  const connectedHuman = room.players.some(
    (p) => !p.isCOM && isConnected(p.seatId),
  );
  if (
    !current ||
    current.isCOM ||
    (!isConnected(current.seatId) && connectedHuman)
  ) {
    room.hostSeatId =
      electHost(room.players, isConnected) ??
      current?.seatId ??
      room.players[0]?.seatId ??
      room.hostSeatId;
  }
  for (const player of room.players)
    player.isHost = player.seatId === room.hostSeatId;
}
