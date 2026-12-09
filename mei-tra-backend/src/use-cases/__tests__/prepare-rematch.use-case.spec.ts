import { PrepareRematchUseCase } from '../prepare-rematch.use-case';
import type { IRoomService } from '../../services/interfaces/room-service.interface';
import { asSeatId } from '../../types/identity.types';
import { RoomStatus } from '../../types/room.types';

describe('PrepareRematchUseCase', () => {
  const host = asSeatId('host');
  const loadState = jest.fn().mockResolvedValue(undefined);
  const service = {
    getRoom: jest.fn(),
    prepareRematch: jest.fn(),
    getRoomGameState: jest.fn().mockResolvedValue({ loadState }),
  };
  const useCase = new PrepareRematchUseCase(service as unknown as IRoomService);
  const flag = process.env.ROOM_REMATCH_ENABLED;
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.ROOM_REMATCH_ENABLED;
    service.getRoom.mockResolvedValue({
      id: 'room',
      hostSeatId: host,
      status: RoomStatus.FINISHED,
    });
    service.prepareRematch.mockResolvedValue({
      id: 'room',
      hostSeatId: host,
      status: RoomStatus.WAITING,
    });
  });
  afterAll(() => {
    if (flag === undefined) delete process.env.ROOM_REMATCH_ENABLED;
    else process.env.ROOM_REMATCH_ENABLED = flag;
  });
  it('prepares the same room for team configuration', async () => {
    const result = await useCase.execute({ roomId: 'room', actorSeatId: host });
    expect(result.success).toBe(true);
    expect(result.room?.id).toBe('room');
    expect(result.room?.status).toBe(RoomStatus.WAITING);
    expect(service.prepareRematch).toHaveBeenCalledWith('room');
  });
  it('rejects a non-host', async () => {
    expect(
      (
        await useCase.execute({
          roomId: 'room',
          actorSeatId: asSeatId('guest'),
        })
      ).success,
    ).toBe(false);
    expect(service.prepareRematch).not.toHaveBeenCalled();
  });
  it.each([RoomStatus.PLAYING, RoomStatus.ABANDONED])(
    'rejects %s',
    async (status) => {
      service.getRoom.mockResolvedValue({
        id: 'room',
        hostSeatId: host,
        status,
      });
      expect(
        (await useCase.execute({ roomId: 'room', actorSeatId: host })).success,
      ).toBe(false);
      expect(service.prepareRematch).not.toHaveBeenCalled();
    },
  );
  it('recovers from a lost acknowledgement without a new match', async () => {
    service.getRoom.mockResolvedValue({
      id: 'room',
      hostSeatId: host,
      status: RoomStatus.WAITING,
    });
    expect(
      (await useCase.execute({ roomId: 'room', actorSeatId: host })).success,
    ).toBe(true);
    expect(service.prepareRematch).not.toHaveBeenCalled();
    expect(loadState).toHaveBeenCalledWith('room');
  });
  it('obeys the rematch switch', async () => {
    process.env.ROOM_REMATCH_ENABLED = 'false';
    expect(
      (await useCase.execute({ roomId: 'room', actorSeatId: host })).success,
    ).toBe(false);
    expect(service.prepareRematch).not.toHaveBeenCalled();
  });
});
