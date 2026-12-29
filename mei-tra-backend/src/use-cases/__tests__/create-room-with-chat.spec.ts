import { asSeatId } from '../../types/identity.types';
/* eslint-disable @typescript-eslint/no-unsafe-assignment */

import { CreateRoomUseCase } from '../create-room.use-case';
import { IRoomService } from '../../services/interfaces/room-service.interface';
import { Room, RoomPlayer, RoomStatus } from '../../types/room.types';

describe('CreateRoomUseCase', () => {
  let createRoomUseCase: CreateRoomUseCase;
  let roomService: jest.Mocked<IRoomService>;

  const roomId = 'game-room-123';
  const userId = 'user-123';
  const hostPlayer: RoomPlayer = {
    socketId: '',
    seatId: asSeatId(userId),
    userId,
    isAuthenticated: true,
    name: 'Test Player',
    team: 0,
    hand: [],
    isPasser: false,
    hasBroken: false,
    hasRequiredBroken: false,
    isReady: false,
    isHost: true,
    joinedAt: new Date(),
  } as RoomPlayer;

  const createdRoom: Room = {
    id: roomId,
    name: 'Test Game Room',
    hostSeatId: asSeatId(userId),
    status: RoomStatus.WAITING,
    settings: {
      maxPlayers: 4,
      isPrivate: false,
      password: null,
      pointsToWin: 10,
      allowSpectators: true,
      gameMode: 'pro',
    },
    players: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    lastActivityAt: new Date(),
  };

  const updatedRoom: Room = {
    ...createdRoom,
    players: [hostPlayer],
  };

  beforeEach(() => {
    roomService = {
      prepareRematch: jest.fn(),
      getRoomLifecycleSnapshot: jest.fn(),
      createNewRoom: jest.fn().mockResolvedValue(createdRoom),
      cancelRoomMembershipReservation: jest.fn().mockResolvedValue(false),
      listRooms: jest.fn().mockResolvedValue([updatedRoom]),
      getRoom: jest.fn().mockResolvedValue(updatedRoom),
      joinRoom: jest.fn().mockResolvedValue(true),
      leaveRoom: jest.fn(),
      getRoomGameState: jest.fn(),
      updatePlayerInRoom: jest.fn(),
      updatePlayersInRoom: jest.fn(),
      updateRoom: jest.fn(),
      deleteRoom: jest.fn(),
      releaseRoomResources: jest.fn(),
      canStartGame: jest.fn(),
      handlePlayerReconnection: jest.fn(),
      restorePlayerFromVacantSeat: jest.fn(),
      convertPlayerToCOM: jest.fn(),
      updateUserGameStats: jest.fn(),
      updateUserLastSeen: jest.fn(),
      fillVacantSeatsWithCOM: jest.fn(),
      initCOMPlaceholders: jest.fn().mockResolvedValue(undefined),
    } as jest.Mocked<IRoomService>;

    createRoomUseCase = new CreateRoomUseCase(roomService);
  });

  it('creates the room, joins the host, initializes COM placeholders, using the atomically created room/chat', async () => {
    const result = await createRoomUseCase.execute({
      roomName: 'Test Game Room',
      pointsToWin: 10,
      gameMode: 'pro',
      comStrength: 'strong',
      comPersonalities: ['steady', null, 'bold'],
      playerName: 'Test Player',
      socketId: 'socket-1',
      authenticatedUser: { id: userId, isAnonymous: false, profile: {} as any },
    });

    expect(result.success).toBe(true);
    expect(roomService.createNewRoom).toHaveBeenCalledWith(
      'Test Game Room',
      expect.objectContaining({
        userId,
        socketId: 'socket-1',
      }),
      10,
      'pro',
      'strong',
      ['steady', null, 'bold'],
    );
    expect(roomService.joinRoom).toHaveBeenCalledWith(
      roomId,
      expect.objectContaining({
        userId,
        name: 'Test Player',
      }),
    );
    expect(roomService.initCOMPlaceholders).toHaveBeenCalledWith(roomId);
    expect(result.data?.room).toEqual(updatedRoom);
    expect(result.data?.hostPlayer).toEqual(hostPlayer);
  });

  it.each([0, 1000, 1.5, NaN, undefined])(
    '不正な勝利点数 %s は部屋を作成しない',
    async (points) => {
      const result = await createRoomUseCase.execute({
        roomName: 'Test',
        pointsToWin: points as number,
        playerName: 'Host',
        socketId: 'socket',
        authenticatedUser: {
          id: userId,
          isAnonymous: false,
          profile: {} as any,
        },
      });
      expect(result).toMatchObject({
        success: false,
        errorMessage: 'Invalid victory points',
      });
      expect(roomService.createNewRoom).not.toHaveBeenCalled();
      expect(
        roomService.cancelRoomMembershipReservation,
      ).not.toHaveBeenCalled();
    },
  );
  it('does not publish a room when atomic room/chat creation fails', async () => {
    roomService.createNewRoom.mockRejectedValueOnce(
      new Error('chat storage failed'),
    );
    const result = await createRoomUseCase.execute({
      roomName: 'Test Game Room',
      pointsToWin: 10,
      playerName: 'Test Player',
      socketId: 'socket-1',
      authenticatedUser: { id: userId, isAnonymous: false, profile: {} as any },
    });
    expect(result.success).toBe(false);
    expect(roomService.joinRoom).not.toHaveBeenCalled();
  });

  it('cleans up the room and reservation when the host cannot join', async () => {
    roomService.joinRoom.mockResolvedValueOnce(false);

    const result = await createRoomUseCase.execute({
      roomName: 'Test Game Room',
      pointsToWin: 10,
      playerName: 'Test Player',
      socketId: 'socket-1',
      authenticatedUser: { id: userId, isAnonymous: false, profile: {} as any },
    });

    expect(result.success).toBe(false);
    expect(roomService.deleteRoom).toHaveBeenCalledWith(roomId);
    expect(roomService.cancelRoomMembershipReservation).toHaveBeenCalledWith(
      userId,
    );
    expect(roomService.initCOMPlaceholders).not.toHaveBeenCalled();
  });
  it('rejects an invalid game mode before creating a room', async () => {
    const result = await createRoomUseCase.execute({
      roomName: 'Invalid mode room',
      pointsToWin: 10,
      gameMode: 'invalid' as never,
      playerName: 'Test Player',
      socketId: 'socket-1',
      authenticatedUser: { id: userId, isAnonymous: false, profile: {} as any },
    });

    expect(result).toEqual({
      success: false,
      errorMessage: 'Invalid game mode',
    });
    expect(roomService.createNewRoom).not.toHaveBeenCalled();
  });

  it.each([[['reckless']], [['bold', 'bold', 'bold', 'bold']], ['bold']])(
    'rejects the COM personalities %j',
    async (comPersonalities) => {
      const result = await createRoomUseCase.execute({
        roomName: 'Room',
        pointsToWin: 10,
        comPersonalities: comPersonalities as never,
        playerName: 'Test Player',
        socketId: 'socket-1',
        authenticatedUser: {
          id: userId,
          isAnonymous: false,
          profile: {} as any,
        },
      });

      expect(result).toEqual({
        success: false,
        errorMessage: 'Invalid COM personality',
      });
      expect(roomService.createNewRoom).not.toHaveBeenCalled();
    },
  );

  it('rejects an unknown COM strength before creating a room', async () => {
    const result = await createRoomUseCase.execute({
      roomName: 'Invalid COM room',
      pointsToWin: 10,
      comStrength: 'expert' as never,
      playerName: 'Test Player',
      socketId: 'socket-1',
      authenticatedUser: { id: userId, isAnonymous: false, profile: {} as any },
    });

    expect(result).toEqual({
      success: false,
      errorMessage: 'Invalid COM strength',
    });
    expect(roomService.createNewRoom).not.toHaveBeenCalled();
  });
});
