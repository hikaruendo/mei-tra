import { nextComPersonality } from '@contracts/room';
import { toRoomContract } from '../../adapters/room-adapters';
import { IRoomService } from '../../services/interfaces/room-service.interface';
import { asSeatId } from '../../types/identity.types';
import { Room, RoomStatus } from '../../types/room.types';
import { UpdateComPersonalityUseCase } from '../update-com-personality.use-case';

const seat = (name: string, isCOM: boolean) => ({
  socketId: '',
  seatId: asSeatId(name),
  name,
  isCOM,
  hand: [],
  team: 0 as const,
  isPasser: false,
  isReady: true,
  isHost: !isCOM,
  joinedAt: new Date(),
});

const waitingRoom: Room = {
  id: 'room-1',
  name: 'Room',
  hostSeatId: asSeatId('host'),
  status: RoomStatus.WAITING,
  settings: {
    maxPlayers: 4,
    isPrivate: false,
    password: null,
    pointsToWin: 5,
    allowSpectators: true,
    comStrength: 'strong',
  },
  players: [
    seat('host', false),
    seat('COM 1', true),
    seat('COM 2', true),
    seat('friend', false),
  ],
  createdAt: new Date(),
  updatedAt: new Date(),
  lastActivityAt: new Date(),
};

describe('UpdateComPersonalityUseCase', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.COM_SEARCH_ENABLED = 'true';
    delete process.env.COM_PERSONALITY_ENABLED;
  });
  afterEach(() => {
    process.env = { ...env };
  });

  const run = async (
    request: {
      actor?: string;
      comNumber?: number;
      personality?: unknown;
    } = {},
    room: Room | null = waitingRoom,
  ) => {
    const updateRoom = jest.fn((_id: string, updates: Partial<Room>) =>
      Promise.resolve({ ...waitingRoom, ...updates }),
    );
    const useCase = new UpdateComPersonalityUseCase({
      getRoom: jest.fn().mockResolvedValue(room),
      updateRoom,
    } as Partial<IRoomService> as IRoomService);
    const result = await useCase.execute({
      roomId: 'room-1',
      actorSeatId: asSeatId(request.actor ?? 'host'),
      comNumber: request.comNumber ?? 2,
      personality: (request.personality === undefined
        ? 'steady'
        : request.personality) as null,
    });
    return { result, updateRoom };
  };

  it('keeps the other COMs and sends the change to every client', async () => {
    const { result } = await run(
      {},
      {
        ...waitingRoom,
        settings: {
          ...waitingRoom.settings,
          comPersonalities: ['bold', null, 'whimsical'],
        },
      },
    );

    expect(result.success).toBe(true);
    expect(
      toRoomContract(result.updatedRoom!).settings.comPersonalities,
    ).toEqual(['bold', 'steady', 'whimsical']);
  });

  it('goes back to おまかせ', async () => {
    const { result } = await run({ personality: null });
    expect(result.updatedRoom?.settings.comPersonalities).toEqual([
      null,
      null,
      null,
    ]);
  });

  it.each([
    [
      'a guest',
      { actor: 'friend' },
      waitingRoom,
      'Only the host can change COM personalities',
    ],
    [
      'an unknown personality',
      { personality: 'later' },
      waitingRoom,
      'Invalid COM personality',
    ],
    [
      'a COM that is not seated',
      { comNumber: 3 },
      waitingRoom,
      'Failed to change the COM personality',
    ],
    [
      'a number no COM can have',
      { comNumber: 0 },
      waitingRoom,
      'Failed to change the COM personality',
    ],
    ['a room that is gone', {}, null, 'Room not found'],
    [
      'a match in progress',
      {},
      { ...waitingRoom, status: RoomStatus.PLAYING },
      'COM personalities can only be changed while waiting',
    ],
    [
      'a room of よわい COMs',
      {},
      {
        ...waitingRoom,
        settings: { ...waitingRoom.settings, comStrength: 'normal' as const },
      },
      'Failed to change the COM personality',
    ],
  ])('refuses %s', async (_case, request, room, error) => {
    const { result, updateRoom } = await run(request, room);
    expect(result).toEqual({ success: false, error });
    expect(updateRoom).not.toHaveBeenCalled();
  });

  it('comes back to おまかせ after the last personality', () => {
    const seen = [nextComPersonality(null)];
    while (seen.at(-1)) seen.push(nextComPersonality(seen.at(-1)!));
    expect(seen).toEqual(['bold', 'trump-saver', 'steady', 'whimsical', null]);
  });
});
