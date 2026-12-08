import type { DomainPlayer, GameState } from '../types/game.types';
import { toDomainPlayer } from '../adapters/player-adapters';
import type { Room, RoomPlayer } from '../types/room.types';

type RuntimeGameRoster = Pick<GameState, 'players'>;

function projectGamePlayer(
  roomPlayer: RoomPlayer,
  gameplaySource?: DomainPlayer | null,
): DomainPlayer {
  return toDomainPlayer({
    ...roomPlayer,
    hand: [...(gameplaySource?.hand ?? [])],
    isPasser: gameplaySource?.isPasser ?? false,
    hasBroken: gameplaySource?.hasBroken ?? false,
    hasRequiredBroken: gameplaySource?.hasRequiredBroken ?? false,
  });
}

/** Stage metadata only. Gameplay remains owned by the current game state. */
export function stageRoomSeat(
  room: Pick<Room, 'players'>,
  player: RoomPlayer,
): void {
  const normalized = {
    ...player,
    hand: [],
    isPasser: false,
    hasBroken: false,
    hasRequiredBroken: false,
  };
  const index = room.players.findIndex((p) => p.seatId === player.seatId);
  if (index === -1) room.players.push(normalized);
  else room.players[index] = normalized;
}

export function reconcileRuntimeRoster(
  state: RuntimeGameRoster,
  roomPlayers: RoomPlayer[],
): void {
  const currentPlayers = new Map(
    state.players.map((player) => [player.seatId, player]),
  );

  state.players = roomPlayers.map((roomPlayer) =>
    projectGamePlayer(
      roomPlayer,
      currentPlayers.get(roomPlayer.seatId) ?? null,
    ),
  );
}
