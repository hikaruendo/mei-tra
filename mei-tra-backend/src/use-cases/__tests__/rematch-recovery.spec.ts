import { StartGameUseCase } from '../start-game.use-case';
import { WatchRoomUseCase } from '../watch-room.use-case';
import type { IRoomService } from '../../services/interfaces/room-service.interface';
import { asSeatId } from '../../types/identity.types';
import { RoomStatus } from '../../types/room.types';

describe('prepared rematch recovery', () => {
  const flag = process.env.ROOM_REMATCH_ENABLED;
  afterEach(() => {
    if (flag === undefined) delete process.env.ROOM_REMATCH_ENABLED;
    else process.env.ROOM_REMATCH_ENABLED = flag;
  });
  const service = (latestMatchId: string | null) => ({
    getRoom: jest.fn().mockResolvedValue({
      id: 'room',
      status: RoomStatus.WAITING,
      hostSeatId: asSeatId('host'),
      players: [{ seatId: asSeatId('host') }],
      settings: { allowSpectators: true },
    }),
    getRoomGameState: jest
      .fn()
      .mockResolvedValue({ getState: () => ({ players: [] }) }),
    getRoomLifecycleSnapshot: jest
      .fn()
      .mockResolvedValue({ status: RoomStatus.WAITING, latestMatchId }),
    canStartGame: jest.fn().mockResolvedValue({
      canStart: false,
      reason: 'start validation reached',
    }),
  });
  it('blocks a prepared rematch when the switch is disabled', async () => {
    process.env.ROOM_REMATCH_ENABLED = 'false';
    const rooms = service('completed-match');
    const result = await new StartGameUseCase(
      rooms as unknown as IRoomService,
    ).execute({ roomId: 'room', actorSeatId: asSeatId('host') });
    expect(result.errorMessage).toBe('Rematches are disabled');
    expect(rooms.canStartGame).not.toHaveBeenCalled();
  });
  it('does not block a first match when rematches are disabled', async () => {
    process.env.ROOM_REMATCH_ENABLED = 'false';
    const rooms = service(null);
    await new StartGameUseCase(rooms as unknown as IRoomService).execute({
      roomId: 'room',
      actorSeatId: asSeatId('host'),
    });
    expect(rooms.canStartGame).toHaveBeenCalled();
  });
  it('requests a lobby return for a spectator recovering into a waiting room', async () => {
    const rooms = service('completed-match');
    const result = await new WatchRoomUseCase(
      rooms as unknown as IRoomService,
    ).execute({ roomId: 'room' });
    expect(result).toMatchObject({ success: false, returnToLobby: true });
  });
});
