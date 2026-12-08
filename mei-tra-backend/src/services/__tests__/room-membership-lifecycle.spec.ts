import { GameStateFactory } from '../game-state.factory';
import { RoomJoinService } from '../room-join.service';
import { RoomMembershipService } from '../room-membership.service';
import { RoomService } from '../room.service';
import { IRoomRepository } from '../../repositories/interfaces/room.repository.interface';
import { IUserProfileRepository } from '../../repositories/interfaces/user-profile.repository.interface';
import { IComPlayerService } from '../interfaces/com-player-service.interface';
import { ActiveRoomMembershipConflictError } from '../../types/room-membership.types';
import { Room, RoomStatus } from '../../types/room.types';
import { GameStateService } from '../game-state.service';
import { asSeatId } from '../../types/identity.types';

describe('RoomService active membership lifecycle', () => {
  const room: Room = {
    id: 'room-1',
    name: 'Room 1',
    hostSeatId: asSeatId('user-1'),
    status: RoomStatus.WAITING,
    settings: {
      maxPlayers: 4,
      isPrivate: false,
      password: null,
      pointsToWin: 5,
      allowSpectators: true,
    },
    players: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    lastActivityAt: new Date(),
  };

  const membership = {
    userId: 'user-1',
    roomId: 'room-1',
    seatId: 'user-1',
    status: 'active' as const,
    membershipVersion: 2,
    transitionId: 'transition-1',
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSeenAt: new Date(),
  };

  let roomRepository: jest.Mocked<IRoomRepository>;
  let membershipService: {
    get: jest.Mock;
    claim: jest.Mock;
    release: jest.Mock;
    releaseBySeat: jest.Mock;
    releaseRoom: jest.Mock;
  };
  let roomJoinService: { joinRoom: jest.Mock };
  let service: RoomService;

  beforeEach(() => {
    roomRepository = {
      delete: jest.fn(),
      update: jest.fn(),
      updateLastActivity: jest.fn(),
    } as unknown as jest.Mocked<IRoomRepository>;
    membershipService = {
      get: jest.fn().mockResolvedValue(null),
      claim: jest.fn(),
      release: jest.fn().mockResolvedValue('released'),
      releaseBySeat: jest.fn().mockResolvedValue(true),
      releaseRoom: jest.fn().mockResolvedValue(0),
    };
    roomJoinService = { joinRoom: jest.fn() };
    service = new RoomService(
      roomRepository,
      {} as IUserProfileRepository,
      {
        createGameState: jest.fn(() => ({
          setRoomId: jest.fn(),
          loadState: jest.fn().mockResolvedValue(undefined),
        })),
      } as unknown as GameStateFactory,
      {} as IComPlayerService,
      membershipService as unknown as RoomMembershipService,
      undefined,
      undefined,
      undefined,
      roomJoinService as unknown as RoomJoinService,
    );
    jest.spyOn(service, 'getRoom').mockResolvedValue(room);
    jest
      .spyOn(service, 'getRoomGameState')
      .mockResolvedValue({} as GameStateService);
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  it('rejects a cross-room conflict before mutating the target room', async () => {
    membershipService.get.mockResolvedValue({
      ...membership,
      roomId: 'room-existing',
    });

    await expect(
      service.joinRoom('room-1', {
        socketId: 'socket-1',
        seatId: asSeatId('user-1'),
        userId: 'user-1',
        name: 'Player 1',
      }),
    ).rejects.toBeInstanceOf(ActiveRoomMembershipConflictError);

    expect(service.getRoomGameState).not.toHaveBeenCalled();
    expect(roomJoinService.joinRoom).not.toHaveBeenCalled();
  });

  it('joins with the persisted room seat id and leaves claiming to the atomic writer', async () => {
    const roomWithResolvedSeat: Room = {
      ...room,
      hostSeatId: asSeatId('seat-1'),
      players: [
        {
          socketId: 'socket-old',
          seatId: asSeatId('seat-1'),
          userId: 'user-1',
          isAuthenticated: true,
          name: 'Player 1',
          hand: [],
          team: 0,
          isPasser: false,
          isReady: true,
          isHost: true,
          joinedAt: new Date(),
        },
      ],
    };
    jest.spyOn(service, 'getRoom').mockResolvedValue(roomWithResolvedSeat);
    roomJoinService.joinRoom.mockResolvedValue(true);

    await expect(
      service.joinRoom('room-1', {
        socketId: 'socket-new',
        seatId: asSeatId('user-1'),
        userId: 'user-1',
        name: 'Player 1',
      }),
    ).resolves.toBe(true);

    expect(membershipService.claim).not.toHaveBeenCalled();
    const joinRequest: unknown = roomJoinService.joinRoom.mock.calls[0]?.[0];
    expect(joinRequest).toMatchObject({
      user: { seatId: asSeatId('seat-1') },
    });
    expect(membershipService.get).toHaveBeenCalledWith('user-1');
  });

  it('rejects an ambiguous authenticated room identity before claiming membership', async () => {
    const duplicatePlayer = {
      socketId: 'socket-old',
      userId: 'user-1',
      isAuthenticated: true,
      name: 'Player 1',
      hand: [],
      team: 0 as const,
      isPasser: false,
      isReady: true,
      isHost: false,
      joinedAt: new Date(),
    };
    jest.spyOn(service, 'getRoom').mockResolvedValue({
      ...room,
      players: [
        { ...duplicatePlayer, seatId: asSeatId('seat-1') },
        { ...duplicatePlayer, seatId: asSeatId('seat-2') },
      ],
    });

    await expect(
      service.joinRoom('room-1', {
        socketId: 'socket-new',
        seatId: asSeatId('user-1'),
        userId: 'user-1',
        name: 'Player 1',
      }),
    ).rejects.toThrow('Ambiguous room player identity');

    expect(membershipService.claim).not.toHaveBeenCalled();
    expect(roomJoinService.joinRoom).not.toHaveBeenCalled();
  });

  it('does not release membership separately when the atomic join fails', async () => {
    roomJoinService.joinRoom.mockResolvedValue(false);

    await expect(
      service.joinRoom('room-1', {
        socketId: 'socket-1',
        seatId: asSeatId('user-1'),
        userId: 'user-1',
        name: 'Player 1',
      }),
    ).resolves.toBe(false);

    expect(membershipService.release).not.toHaveBeenCalled();
    expect(membershipService.releaseBySeat).not.toHaveBeenCalled();
  });

  it('preserves an existing same-room membership when reconnect joining fails', async () => {
    roomJoinService.joinRoom.mockResolvedValue(false);

    await service.joinRoom('room-1', {
      socketId: 'socket-2',
      seatId: asSeatId('user-1'),
      userId: 'user-1',
      name: 'Player 1',
    });

    expect(membershipService.release).not.toHaveBeenCalled();
  });

  it('releases all memberships when a room becomes inactive', async () => {
    roomRepository.update.mockResolvedValue({
      ...room,
      status: RoomStatus.ABANDONED,
    });

    await expect(
      service.updateRoomStatus('room-1', RoomStatus.ABANDONED),
    ).resolves.toBe(true);

    expect(membershipService.releaseRoom).toHaveBeenCalledWith('room-1');
  });
  it('retains current memberships after completion so the room can be reused', async () => {
    jest.spyOn(service, 'getRoom').mockResolvedValue({
      ...room,
      status: RoomStatus.PLAYING,
    });
    roomRepository.update.mockResolvedValue({
      ...room,
      status: RoomStatus.FINISHED,
    });
    await expect(
      service.updateRoomStatus('room-1', RoomStatus.FINISHED),
    ).resolves.toBe(true);
    expect(membershipService.releaseRoom).not.toHaveBeenCalled();
  });
});
