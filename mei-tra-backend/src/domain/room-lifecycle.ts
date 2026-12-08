import type { GameState } from '../types/game.types';
import { RoomStatus, type Room } from '../types/room.types';
import { hasStartedGamePhase } from './game-phase';

export function resolveRoomLifecycle(
  room: Pick<Room, 'status'>,
  state: Pick<GameState, 'gamePhase' | 'gameOver'>,
): 'waiting' | 'playing' | 'finished' | 'abandoned' {
  if (room.status === RoomStatus.ABANDONED) return 'abandoned';
  if (state.gameOver || room.status === RoomStatus.FINISHED) return 'finished';
  if (
    room.status === RoomStatus.PLAYING ||
    hasStartedGamePhase(state.gamePhase)
  )
    return 'playing';
  return 'waiting';
}
