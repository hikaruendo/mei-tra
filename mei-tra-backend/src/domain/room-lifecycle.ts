import { RoomStatus, type Room } from '../types/room.types';

export type RoomLifecycle = 'waiting' | 'playing' | 'finished' | 'abandoned';
type RoomAction =
  | 'prepare-rematch'
  | 'start'
  | 'join'
  | 'reconnect'
  | 'watch'
  | 'edit-lobby'
  | 'lobby'
  | 'run-game'
  | 'list';

/** Room lifecycle belongs to rooms.status; a trick phase is never a fallback. */
export function resolveRoomLifecycle(
  room: Pick<Room, 'status'>,
): RoomLifecycle {
  switch (room.status) {
    case RoomStatus.WAITING:
    case RoomStatus.READY:
      return 'waiting';
    case RoomStatus.PLAYING:
      return 'playing';
    case RoomStatus.FINISHED:
      return 'finished';
    case RoomStatus.ABANDONED:
      return 'abandoned';
  }
}

const ALLOWED: Record<RoomAction, readonly RoomLifecycle[]> = {
  start: ['waiting', 'finished'],
  'prepare-rematch': ['finished'],
  join: ['waiting', 'playing'],
  reconnect: ['waiting', 'playing', 'finished'],
  watch: ['playing', 'finished'],
  'edit-lobby': ['waiting'],
  lobby: ['waiting'],
  'run-game': ['playing'],
  list: ['waiting', 'playing'],
};

export function allowsRoomAction(
  room: Pick<Room, 'status'>,
  action: RoomAction,
): boolean {
  if (action === 'edit-lobby') return room.status === RoomStatus.WAITING;
  return ALLOWED[action].includes(resolveRoomLifecycle(room));
}
