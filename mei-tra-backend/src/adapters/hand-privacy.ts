import type { PlayerContract } from '@contracts/game';

type HandCarrier = Pick<PlayerContract, 'seatId' | 'hand'> &
  Partial<Pick<PlayerContract, 'userId' | 'isCOM'>>;

function isHandCarrier(value: unknown): value is HandCarrier {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as HandCarrier).seatId === 'string' &&
    Array.isArray((value as HandCarrier).hand)
  );
}

function isPlayerList(value: unknown): value is HandCarrier[] {
  return Array.isArray(value) && value.some(isHandCarrier);
}

/**
 * Player lists sit at the top level (`update-players`), under `players`
 * (`game-state`, `card-played`, `room-sync`, ...) and under `room.players`
 * (`room-sync`). Other `{ seatId, hand }` objects, such as
 * `broken-hand-revealed`, are public reveals and are not touched.
 */
function collectPlayerLists(payload: unknown): HandCarrier[][] {
  if (isPlayerList(payload)) {
    return [payload];
  }
  if (typeof payload !== 'object' || payload === null) {
    return [];
  }

  const record = payload as { players?: unknown; room?: unknown };
  const lists: HandCarrier[][] = [];
  if (isPlayerList(record.players)) {
    lists.push(record.players);
  }
  const room = record.room as { players?: unknown } | null | undefined;
  if (typeof room === 'object' && room !== null && isPlayerList(room.players)) {
    lists.push(room.players);
  }
  return lists;
}

export function payloadCarriesHands(payload: unknown): boolean {
  return collectPlayerLists(payload).some((players) =>
    players.some((player) => isHandCarrier(player) && player.hand.length > 0),
  );
}

/** The seat the viewer occupies in this payload's own roster, if any. */
export function findViewerSeatId(
  payload: unknown,
  viewerUserId: string | undefined,
): string | null {
  if (!viewerUserId) {
    return null;
  }
  for (const players of collectPlayerLists(payload)) {
    const seat = players.find(
      (player) =>
        isHandCarrier(player) &&
        !player.isCOM &&
        player.userId === viewerUserId,
    );
    if (seat) {
      return seat.seatId;
    }
  }
  return null;
}

function maskList<T>(players: T[], viewerSeatId: string | null): T[] {
  return players.map((player) =>
    isHandCarrier(player) && player.seatId !== viewerSeatId
      ? { ...player, hand: player.hand.map(() => '') }
      : player,
  );
}

/**
 * Copy of `payload` in which every player's hand except the viewer's own is
 * replaced by blanks of the same length. A viewer without a seat (spectator,
 * unauthenticated socket, replaced by COM) sees only counts.
 */
export function maskHandsForViewer<T>(
  payload: T,
  viewerUserId: string | undefined,
): T {
  if (!payloadCarriesHands(payload)) {
    return payload;
  }
  const viewerSeatId = findViewerSeatId(payload, viewerUserId);

  if (isPlayerList(payload)) {
    return maskList(payload, viewerSeatId) as T;
  }

  const record = payload as { players?: unknown; room?: unknown };
  const next: Record<string, unknown> = { ...record };
  if (isPlayerList(record.players)) {
    next.players = maskList(record.players, viewerSeatId);
  }
  const room = record.room as { players?: unknown } | null | undefined;
  if (typeof room === 'object' && room !== null && isPlayerList(room.players)) {
    next.room = { ...room, players: maskList(room.players, viewerSeatId) };
  }
  return next as T;
}
