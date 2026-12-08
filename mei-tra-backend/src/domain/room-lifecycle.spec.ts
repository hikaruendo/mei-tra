import { allowsRoomAction, resolveRoomLifecycle } from './room-lifecycle';
import { RoomStatus } from '../types/room.types';

describe('room lifecycle policy', () => {
  it.each([
    [RoomStatus.WAITING, true, true, false, true],
    [RoomStatus.READY, true, true, false, false],
    [RoomStatus.PLAYING, false, true, true, false],
    [RoomStatus.FINISHED, true, false, true, false],
    [RoomStatus.ABANDONED, false, false, false, false],
  ] as const)(
    '%s shares one policy across all entry points',
    (status, start, join, watch, edit) => {
      const room = { status };
      expect(allowsRoomAction(room, 'start')).toBe(start);
      expect(allowsRoomAction(room, 'join')).toBe(join);
      expect(allowsRoomAction(room, 'watch')).toBe(watch);
      expect(allowsRoomAction(room, 'edit-lobby')).toBe(edit);
      expect(allowsRoomAction(room, 'reconnect')).toBe(
        status !== RoomStatus.ABANDONED,
      );
      expect(allowsRoomAction(room, 'run-game')).toBe(
        status === RoomStatus.PLAYING,
      );
    },
  );

  it('does not infer a room lifecycle from a stale trick phase or result', () => {
    const room = {
      status: RoomStatus.WAITING,
      gamePhase: 'play',
      gameOver: { winningTeam: 0 },
    };
    expect(resolveRoomLifecycle(room)).toBe('waiting');
    expect(allowsRoomAction(room, 'watch')).toBe(false);
  });
});
