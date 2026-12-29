import { RoomService } from '../room.service';

describe('RoomService.updateRoom', () => {
  it('hands new COM settings to the cached game state, so the next match uses them', async () => {
    const settings = { comStrength: 'strong', comPersonalities: ['bold'] };
    const room = { id: 'room-1', settings };
    const setRoomId = jest.fn();
    const service = new RoomService(
      {
        update: jest.fn().mockResolvedValue(room),
        updateLastActivity: jest.fn().mockResolvedValue(undefined),
        findAll: jest.fn().mockResolvedValue([]),
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    (
      service as unknown as { roomGameStates: Map<string, unknown> }
    ).roomGameStates.set('room-1', { setRoomId });

    await service.updateRoom('room-1', { settings: settings as never });

    expect(setRoomId).toHaveBeenCalledWith('room-1', settings);
  });
});
