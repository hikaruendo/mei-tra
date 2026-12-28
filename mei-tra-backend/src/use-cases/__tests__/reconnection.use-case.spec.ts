import { ReconnectionUseCase } from '../reconnection.use-case';
import { IRoomService } from '../../services/interfaces/room-service.interface';
import { IGameStateService } from '../../services/interfaces/game-state-service.interface';
import { RoomStatus } from '../../types/room.types';
import { UserProfile } from '../../types/user.types';
import { RoomMembershipService } from '../../services/room-membership.service';
import { asSeatId } from '../../types/identity.types';
import type { GameStatePayload } from '@contracts/game';

const createRoomMembershipService = (): RoomMembershipService =>
  ({
    get: jest.fn().mockResolvedValue(null),
    claim: jest
      .fn()
      .mockImplementation((userId: string, roomId: string, seatId: string) =>
        Promise.resolve({
          result: 'reconnected',
          membership: {
            userId,
            roomId,
            seatId,
            status: 'active',
            membershipVersion: 2,
            transitionId: 'transition-1',
            createdAt: new Date(),
            updatedAt: new Date(),
            lastSeenAt: new Date(),
          },
        }),
      ),
  }) as unknown as RoomMembershipService;

describe('ReconnectionUseCase', () => {
  it('does not load game state after the room has been deleted', async () => {
    const roomService = {
      getRoom: jest.fn().mockResolvedValue(null),
      getRoomGameState: jest.fn(),
    } as Partial<IRoomService> as IRoomService;
    const gameState = {
      upsertSessionUser: jest.fn(),
    } as Partial<IGameStateService> as IGameStateService;
    const useCase = new ReconnectionUseCase(
      roomService,
      gameState,
      createRoomMembershipService(),
    );

    const result = await useCase.execute({
      roomId: 'deleted-room',
      socketId: 'socket-1',
      authenticatedUser: {
        id: 'user-1',
        email: 'user@example.com',
        isAnonymous: false,
        profile: {} as UserProfile,
      },
    });

    expect(result).toEqual(
      expect.objectContaining({
        success: false,
        code: 'roomUnavailable',
      }),
    );
    expect(roomService.getRoomGameState).not.toHaveBeenCalled();
  });

  it('does not load an active snapshot after the room has been deleted', async () => {
    const roomService = {
      getRoom: jest.fn().mockResolvedValue(null),
      getRoomGameState: jest.fn(),
    } as Partial<IRoomService> as IRoomService;
    const gameState = {
      upsertSessionUser: jest.fn(),
    } as Partial<IGameStateService> as IGameStateService;
    const useCase = new ReconnectionUseCase(
      roomService,
      gameState,
      createRoomMembershipService(),
    );

    const snapshot = await useCase.getActiveGameSnapshot({
      roomId: 'deleted-room',
      authenticatedUser: {
        id: 'user-1',
        email: 'user@example.com',
        isAnonymous: false,
        profile: {} as UserProfile,
      },
    });

    expect(snapshot).toBeNull();
    expect(roomService.getRoomGameState).not.toHaveBeenCalled();
  });

  it('loads a waiting-room snapshot without reconnect side effects', async () => {
    const room = {
      id: 'room-1',
      hostSeatId: asSeatId('seat-1'),
      status: RoomStatus.WAITING,
      players: [
        {
          seatId: asSeatId('seat-1'),
          socketId: 'socket-1',
          userId: 'user-1',
          isAuthenticated: true,
          name: 'User 1',
          hand: [],
          team: 0 as const,
          isReady: true,
          isHost: true,
          isPasser: false,
          joinedAt: new Date(),
        },
      ],
    };
    const roomGameState = {
      getState: jest.fn().mockReturnValue({ gamePhase: 'waiting' }),
      findSessionUserByUserId: jest.fn(),
    };
    const roomService = {
      getRoom: jest.fn().mockResolvedValue(room),
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      listRooms: jest.fn().mockResolvedValue([room]),
      handlePlayerReconnection: jest.fn(),
      initCOMPlaceholders: jest.fn(),
    } as Partial<IRoomService> as IRoomService;
    const gameState = {
      upsertSessionUser: jest.fn(),
    } as Partial<IGameStateService> as IGameStateService;
    const roomMembershipService = createRoomMembershipService();
    const useCase = new ReconnectionUseCase(
      roomService,
      gameState,
      roomMembershipService,
    );

    const snapshot = await useCase.getWaitingRoomSnapshot({
      roomId: 'room-1',
      authenticatedUser: {
        id: 'user-1',
        email: 'user@example.com',
        isAnonymous: false,
        profile: {} as UserProfile,
      },
    });

    expect(snapshot).toEqual({
      roomId: 'room-1',
      roomsList: [room],
      room,
      selfSeatId: 'seat-1',
      selfName: 'User 1',
      selfTeam: 0,
      isHost: true,
    });
    expect(roomMembershipService.claim).not.toHaveBeenCalled();
    expect(roomService.handlePlayerReconnection).not.toHaveBeenCalled();
    expect(roomService.initCOMPlaceholders).not.toHaveBeenCalled();
    expect(gameState.upsertSessionUser).not.toHaveBeenCalled();
  });

  it('uses the persisted room player mapping after an active-game restart', async () => {
    const roomGameState = {
      findSessionUserByUserId: jest.fn().mockReturnValue(null),
      findSessionUserBySeatId: jest.fn().mockReturnValue(null),
      findPlayerByActorId: jest.fn().mockReturnValue(null),
      getState: () => ({
        players: [
          {
            seatId: asSeatId('seat-1'),
            name: 'User 1',
            team: 0,
            hand: ['A♠'],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
          {
            seatId: asSeatId('p2'),
            name: 'User 2',
            team: 1,
            hand: ['K♠'],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
        ],
        gamePhase: 'play',
        currentPlayerIndex: 0,
        blowState: {
          declarations: [],
          actionHistory: [],
          currentTrump: null,
          currentHighestDeclaration: null,
          lastPasserSeatId: null,
          isRoundCancelled: false,
          currentBlowIndex: 0,
        },
        playState: {
          currentField: null,
          negriCard: null,
          neguri: {},
          fields: [],
          lastWinnerSeatId: null,
          openDeclared: false,
          openDeclarerSeatId: null,
        },
        teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
        pointsToWin: 10,
      }),
    };
    const roomService = {
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      getRoom: jest.fn().mockResolvedValue({
        id: 'room-1',
        hostId: 'seat-1',
        status: RoomStatus.PLAYING,
        settings: { teamNames: undefined },
        players: [
          {
            seatId: asSeatId('seat-1'),
            socketId: 'stale-socket',
            userId: 'user-1',
            isAuthenticated: true,
            name: 'User 1',
            hand: ['A♠'],
            team: 0,
            isReady: true,
            isHost: true,
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
            joinedAt: new Date(),
          },
        ],
      }),
      handlePlayerReconnection: jest.fn().mockResolvedValue({ success: true }),
      listRooms: jest.fn().mockResolvedValue([]),
      initCOMPlaceholders: jest.fn(),
    } as Partial<IRoomService> as IRoomService;
    const gameState = {
      upsertSessionUser: jest.fn(),
    } as Partial<IGameStateService> as IGameStateService;
    const useCase = new ReconnectionUseCase(
      roomService,
      gameState,
      createRoomMembershipService(),
    );
    const profile: UserProfile = {
      id: 'user-1',
      username: 'user-1',
      displayName: 'User 1',
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSeenAt: new Date(),
      gamesPlayed: 0,
      gamesWon: 0,
      totalScore: 0,
      preferences: {
        notifications: true,
        sound: true,
        theme: 'light',
        fontSize: 'standard',
      },
    };

    const result = await useCase.execute({
      roomId: 'room-1',
      socketId: 'socket-1',
      authenticatedUser: {
        id: 'user-1',
        email: 'user@example.com',
        isAnonymous: false,
        profile,
      },
    });

    expect(result).toEqual(
      expect.objectContaining({
        success: true,
        mode: 'active-game',
        reconnectToken: 'seat-1',
      }),
    );
    expect(roomGameState.findPlayerByActorId).not.toHaveBeenCalled();
    expect(roomService.handlePlayerReconnection).toHaveBeenCalledWith(
      'room-1',
      'seat-1',
      'socket-1',
      'user-1',
      'User 1',
    );
    expect(gameState.upsertSessionUser).toHaveBeenCalledWith(
      expect.objectContaining({
        socketId: 'socket-1',
        seatId: 'seat-1',
        userId: 'user-1',
      }),
    );
  });

  it('reclaims a persisted timeout COM after an active-game restart', async () => {
    const roomGameState = {
      findSessionUserByUserId: jest.fn().mockReturnValue(null),
      findSessionUserBySeatId: jest.fn().mockReturnValue(null),
      findPlayerByActorId: jest.fn().mockReturnValue(null),
      getState: () => ({
        players: [
          {
            seatId: asSeatId('seat-1'),
            name: 'COM',
            team: 0,
            hand: ['A♠'],
            isCOM: true,
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
        ],
        gamePhase: 'play',
        currentPlayerIndex: 0,
        currentSeatId: 'seat-1',
        blowState: {
          declarations: [],
          actionHistory: [],
          currentTrump: null,
          currentHighestDeclaration: null,
          lastPasserSeatId: null,
          isRoundCancelled: false,
          currentBlowIndex: 0,
        },
        playState: {
          currentField: null,
          negriCard: null,
          neguri: {},
          fields: [],
          lastWinnerSeatId: null,
          openDeclared: false,
          openDeclarerSeatId: null,
        },
        teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
        pointsToWin: 10,
      }),
    };
    const room = {
      id: 'room-1',
      hostId: 'seat-1',
      status: RoomStatus.PLAYING,
      settings: { teamNames: undefined },
      players: [
        {
          seatId: asSeatId('seat-1'),
          socketId: '',
          userId: 'user-1',
          isAuthenticated: true,
          name: 'COM',
          hand: ['A♠'],
          team: 0,
          isCOM: true,
          isReady: true,
          isHost: true,
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          joinedAt: new Date(),
        },
      ],
    };
    const reconnectedRoom = {
      ...room,
      players: [
        {
          ...room.players[0],
          socketId: 'socket-new',
          name: 'Restored User',
          isCOM: false,
        },
      ],
    };
    const roomService = {
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      getRoom: jest
        .fn()
        .mockResolvedValueOnce(room)
        .mockResolvedValue(reconnectedRoom),
      handlePlayerReconnection: jest.fn().mockResolvedValue({ success: true }),
      listRooms: jest.fn().mockResolvedValue([]),
    } as Partial<IRoomService> as IRoomService;
    const useCase = new ReconnectionUseCase(
      roomService,
      { upsertSessionUser: jest.fn() } as unknown as IGameStateService,
      createRoomMembershipService(),
    );

    const result = await useCase.execute({
      roomId: 'room-1',
      socketId: 'socket-new',
      authenticatedUser: {
        id: 'user-1',
        email: 'user@example.com',
        isAnonymous: false,
        profile: { displayName: 'Restored User' } as UserProfile,
      },
    });

    expect(result).toEqual(
      expect.objectContaining({
        success: true,
        mode: 'active-game',
        selfSeatId: 'seat-1',
      }),
    );
    if (!result.success || result.mode !== 'active-game') {
      throw new Error('Expected an active-game reconnection result');
    }
    expect(result.room.players[0]?.name).toBe('Restored User');
    expect(result.room.players[0]?.isCOM).toBe(false);
    expect(roomService.handlePlayerReconnection).toHaveBeenCalledWith(
      'room-1',
      'seat-1',
      'socket-new',
      'user-1',
      'Restored User',
    );
  });

  it('builds an active-game snapshot without reconnecting or mutating state', async () => {
    const roomGameState = {
      findPlayerByActorId: jest.fn().mockReturnValue(null),
      getState: () => ({
        matchId: 'match-1',
        players: [
          {
            seatId: asSeatId('seat-1'),
            name: 'User 1',
            team: 0,
            hand: ['A♠'],
            isPasser: false,
            hasBroken: true,
            hasRequiredBroken: true,
          },
          {
            seatId: asSeatId('player-2'),
            name: 'User 2',
            team: 1,
            hand: ['K♠'],
            isPasser: false,
            hasBroken: true,
            hasRequiredBroken: true,
          },
        ],
        gamePhase: 'play',
        currentSeatId: asSeatId('player-2'),
        currentPlayerIndex: 1,
        blowState: {
          declarations: [],
          actionHistory: [],
          currentTrump: null,
          currentHighestDeclaration: {
            seatId: asSeatId('seat-1'),
            trumpType: 'zuppe',
            numberOfPairs: 7,
            timestamp: 1,
          },
          lastPasserSeatId: null,
          isRoundCancelled: false,
          currentBlowIndex: 0,
        },
        playState: {
          currentField: null,
          negriCard: null,
          neguri: {},
          fields: [],
          lastWinnerSeatId: null,
          openDeclared: false,
          openDeclarerSeatId: null,
        },
        teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
        agari: 'J♠',
        pointsToWin: 10,
      }),
    };
    const roomService = {
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      getRoom: jest.fn().mockResolvedValue({
        id: 'room-1',
        hostId: 'seat-1',
        status: RoomStatus.PLAYING,
        settings: { teamNames: undefined },
        players: [
          {
            seatId: asSeatId('seat-1'),
            socketId: 'socket-1',
            userId: 'user-1',
            isAuthenticated: true,
            name: 'User 1',
            hand: ['A♠'],
            team: 0,
            isReady: true,
            isHost: true,
            isPasser: false,
            joinedAt: new Date(),
          },
        ],
      }),
      handlePlayerReconnection: jest.fn(),
      listRooms: jest.fn(),
    } as Partial<IRoomService> as IRoomService;
    const gameState = {
      upsertSessionUser: jest.fn(),
    } as Partial<IGameStateService> as IGameStateService;
    const useCase = new ReconnectionUseCase(
      roomService,
      gameState,
      createRoomMembershipService(),
    );

    const snapshot = await useCase.getActiveGameSnapshot({
      roomId: 'room-1',
      authenticatedUser: {
        id: 'user-1',
        email: 'user@example.com',
        isAnonymous: false,
        profile: {
          id: 'user-1',
          username: 'user-1',
          displayName: 'User 1',
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSeenAt: new Date(),
          gamesPlayed: 0,
          gamesWon: 0,
          totalScore: 0,
          preferences: {
            notifications: true,
            sound: true,
            theme: 'light',
            fontSize: 'standard',
          },
        },
      },
    });

    expect(snapshot?.gameState.matchId).toBe('match-1');
    expect(snapshot?.reconnectToken).toBe('seat-1');
    expect(snapshot?.currentTurnSeatId).toBe('player-2');
    expect(snapshot?.gameState.currentTurnSeatId).toBe('player-2');
    expect(snapshot?.gameState.youSeatId).toBe('seat-1');
    expect(snapshot?.gameState.revealedAgari).toBe('J♠');
    expect(snapshot?.gameState.players).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          seatId: 'seat-1',
          handCount: 1,
          hasBroken: true,
          hasRequiredBroken: true,
        }),
        expect.objectContaining({
          seatId: 'player-2',
          handCount: 1,
          hasBroken: false,
          hasRequiredBroken: false,
        }),
      ]),
    );
    expect(snapshot?.gameState.yourHand).toEqual(['A♠']);
    expect(JSON.stringify(snapshot?.gameState)).not.toContain('K♠');
    expect(roomService.handlePlayerReconnection).not.toHaveBeenCalled();
    expect(roomService.listRooms).not.toHaveBeenCalled();
    expect(gameState.upsertSessionUser).not.toHaveBeenCalled();
  });

  it('returns no active-game snapshot for a seat COM has taken over', async () => {
    const comSeat = {
      seatId: asSeatId('seat-1'),
      name: 'COM',
      team: 0,
      hand: ['A♠'],
      isPasser: false,
      hasBroken: false,
      hasRequiredBroken: false,
      isCOM: true,
    };
    const roomGameState = {
      // The user's old session link still points at the seat COM now plays.
      findPlayerByActorId: jest.fn().mockReturnValue(comSeat),
      getState: () => ({ players: [comSeat], gamePhase: 'play' }),
    };
    const roomService = {
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      getRoom: jest.fn().mockResolvedValue({
        id: 'room-1',
        status: RoomStatus.PLAYING,
        players: [
          {
            seatId: asSeatId('seat-1'),
            socketId: '',
            name: 'COM',
            isCOM: true,
            hand: [],
            team: 0,
            isReady: true,
            isHost: false,
            isPasser: false,
            joinedAt: new Date(),
          },
        ],
      }),
      handlePlayerReconnection: jest.fn(),
    } as Partial<IRoomService> as IRoomService;
    const useCase = new ReconnectionUseCase(
      roomService,
      {
        upsertSessionUser: jest.fn(),
      } as Partial<IGameStateService> as IGameStateService,
      createRoomMembershipService(),
    );

    const snapshot = await useCase.getActiveGameSnapshot({
      roomId: 'room-1',
      authenticatedUser: {
        id: 'user-1',
        email: 'user@example.com',
        isAnonymous: false,
        profile: {} as UserProfile,
      },
    });

    expect(roomGameState.findPlayerByActorId).toHaveBeenCalledWith('user-1');
    expect(snapshot).toBeNull();
    expect(roomService.handlePlayerReconnection).not.toHaveBeenCalled();
  });

  it('uses currentSeatId and ignores stale legacy turn fields', async () => {
    const roomGameState = {
      findPlayerByActorId: jest.fn().mockReturnValue(null),
      getState: () => ({
        players: [
          {
            seatId: asSeatId('seat-1'),
            name: 'User 1',
            team: 0,
            hand: ['A♠'],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
          {
            seatId: asSeatId('player-2'),
            name: 'User 2',
            team: 1,
            hand: ['K♠'],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
        ],
        gamePhase: 'blow',
        currentSeatId: asSeatId('seat-1'),
        currentPlayerIndex: 1,
        blowState: {
          declarations: [],
          actionHistory: [],
          currentTrump: null,
          currentHighestDeclaration: null,
          lastPasserSeatId: null,
          isRoundCancelled: false,
          currentBlowIndex: 0,
        },
        playState: {
          currentField: null,
          negriCard: null,
          neguri: {},
          fields: [],
          lastWinnerSeatId: null,
          openDeclared: false,
          openDeclarerSeatId: null,
        },
        teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
        pointsToWin: 10,
      }),
    };
    const roomService = {
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      getRoom: jest.fn().mockResolvedValue({
        id: 'room-1',
        hostId: 'seat-1',
        status: RoomStatus.PLAYING,
        settings: { teamNames: undefined },
        players: [
          {
            seatId: asSeatId('seat-1'),
            socketId: 'socket-1',
            userId: 'user-1',
            isAuthenticated: true,
            name: 'User 1',
            hand: ['A♠'],
            team: 0,
            isReady: true,
            isHost: true,
            isPasser: false,
            joinedAt: new Date(),
          },
        ],
      }),
      handlePlayerReconnection: jest.fn(),
      listRooms: jest.fn(),
    } as Partial<IRoomService> as IRoomService;
    const gameState = {
      upsertSessionUser: jest.fn(),
    } as Partial<IGameStateService> as IGameStateService;
    const useCase = new ReconnectionUseCase(
      roomService,
      gameState,
      createRoomMembershipService(),
    );

    const snapshot = await useCase.getActiveGameSnapshot({
      roomId: 'room-1',
      authenticatedUser: {
        id: 'user-1',
        email: 'user@example.com',
        isAnonymous: false,
        profile: {} as UserProfile,
      },
    });

    expect(snapshot?.currentTurnSeatId).toBe('seat-1');
    expect(snapshot?.gameState.currentTurnSeatId).toBe('seat-1');
  });

  it('reconciles persisted players before reconnecting to a waiting room', async () => {
    const roomPlayers = [
      {
        seatId: asSeatId('p1'),
        socketId: 'stale-socket',
        userId: 'user-1',
        isAuthenticated: true,
        name: 'User 1',
        hand: [],
        team: 0,
        isReady: true,
        isHost: true,
        isPasser: false,
        joinedAt: new Date('2026-04-16T00:00:00.000Z'),
      },
    ];
    const roomGameState = {
      findSessionUserByUserId: jest.fn().mockReturnValue(null),
      findSessionUserBySeatId: jest.fn().mockReturnValue(null),
      getState: () => ({
        players: [],
        gamePhase: 'waiting',
      }),
    };
    const roomService = {
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      getRoom: jest
        .fn()
        .mockResolvedValueOnce({
          id: 'room-1',
          hostId: 'p1',
          status: RoomStatus.WAITING,
          players: roomPlayers,
        })
        .mockResolvedValueOnce({
          id: 'room-1',
          hostId: 'p1',
          status: RoomStatus.WAITING,
          players: roomPlayers,
        })
        .mockResolvedValue({
          id: 'room-1',
          hostId: 'p1',
          status: RoomStatus.WAITING,
          players: roomPlayers,
        }),
      handlePlayerReconnection: jest.fn().mockResolvedValue({ success: true }),
      listRooms: jest.fn().mockResolvedValue([]),
      initCOMPlaceholders: jest.fn().mockResolvedValue(undefined),
    } as Partial<IRoomService> as IRoomService;
    const gameState = {
      upsertSessionUser: jest.fn(),
    } as Partial<IGameStateService> as IGameStateService;

    const useCase = new ReconnectionUseCase(
      roomService,
      gameState,
      createRoomMembershipService(),
    );

    const result = await useCase.execute({
      roomId: 'room-1',
      socketId: 'socket-1',
      authenticatedUser: {
        id: 'user-1',
        email: 'user@example.com',
        isAnonymous: false,
        profile: {
          id: 'user-1',
          username: 'user-1',
          displayName: 'User 1',
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSeenAt: new Date(),
          gamesPlayed: 0,
          gamesWon: 0,
          totalScore: 0,
          preferences: {
            notifications: true,
            sound: true,
            theme: 'light',
            fontSize: 'standard',
          },
        },
      },
    });

    expect(roomService.handlePlayerReconnection).toHaveBeenCalledWith(
      'room-1',
      'p1',
      'socket-1',
      'user-1',
      'User 1',
    );
    expect(result).toEqual(
      expect.objectContaining({
        success: true,
        mode: 'waiting-room',
        selfSeatId: 'p1',
      }),
    );
  });

  it('prefers the unique authenticated room seat over a stale waiting-room session', async () => {
    const roomPlayers = [
      {
        seatId: asSeatId('seat-1'),
        socketId: 'stale-socket',
        userId: 'user-1',
        isAuthenticated: true,
        name: 'User 1',
        hand: [],
        team: 0 as const,
        isReady: true,
        isHost: true,
        isPasser: false,
        joinedAt: new Date(),
      },
      {
        seatId: asSeatId('seat-2'),
        socketId: 'other-socket',
        userId: 'user-2',
        isAuthenticated: true,
        name: 'User 2',
        hand: [],
        team: 1 as const,
        isReady: true,
        isHost: false,
        isPasser: false,
        joinedAt: new Date(),
      },
    ];
    const roomGameState = {
      findSessionUserByUserId: jest.fn().mockReturnValue({
        seatId: 'seat-2',
      }),
      findSessionUserBySeatId: jest.fn().mockReturnValue(null),
      getState: () => ({ players: [], gamePhase: 'waiting' }),
    };
    const roomService = {
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      getRoom: jest.fn().mockResolvedValue({
        id: 'room-1',
        hostId: 'seat-1',
        status: RoomStatus.WAITING,
        players: roomPlayers,
      }),
      handlePlayerReconnection: jest.fn().mockResolvedValue({ success: true }),
      listRooms: jest.fn().mockResolvedValue([]),
      initCOMPlaceholders: jest.fn().mockResolvedValue(undefined),
    } as Partial<IRoomService> as IRoomService;
    const gameState = {
      upsertSessionUser: jest.fn(),
    } as Partial<IGameStateService> as IGameStateService;
    const useCase = new ReconnectionUseCase(
      roomService,
      gameState,
      createRoomMembershipService(),
    );

    const result = await useCase.execute({
      roomId: 'room-1',
      socketId: 'socket-new',
      authenticatedUser: {
        id: 'user-1',
        email: 'user@example.com',
        isAnonymous: false,
        profile: {} as UserProfile,
      },
    });

    expect(result).toEqual(
      expect.objectContaining({
        success: true,
        mode: 'waiting-room',
        selfSeatId: 'seat-1',
      }),
    );
    expect(roomService.handlePlayerReconnection).toHaveBeenCalledWith(
      'room-1',
      'seat-1',
      'socket-new',
      'user-1',
      'user@example.com',
    );
  });

  it('rejects a stale room reconnect when membership belongs to another room', async () => {
    const roomGameState = {
      getState: jest.fn(() => ({
        players: [
          {
            seatId: asSeatId('seat-1'),
            name: 'User 1',
            team: 0,
            hand: [],
          },
        ],
        gamePhase: 'play',
        currentPlayerIndex: 0,
      })),
    };
    const roomService = {
      getRoom: jest.fn().mockResolvedValue({
        id: 'room-stale',
        hostSeatId: asSeatId('seat-1'),
        status: RoomStatus.PLAYING,
        players: [
          {
            seatId: asSeatId('seat-1'),
            userId: 'user-1',
            isAuthenticated: true,
          },
        ],
      }),
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      handlePlayerReconnection: jest.fn(),
    } as Partial<IRoomService> as IRoomService;
    const membershipService = {
      get: jest.fn().mockResolvedValue({
        userId: 'user-1',
        roomId: 'room-current',
        seatId: asSeatId('seat-current'),
      }),
    } as unknown as RoomMembershipService;
    const useCase = new ReconnectionUseCase(
      roomService,
      { upsertSessionUser: jest.fn() } as unknown as IGameStateService,
      membershipService,
    );

    const result = await useCase.execute({
      roomId: 'room-stale',
      socketId: 'socket-1',
      authenticatedUser: {
        id: 'user-1',
        email: 'user@example.com',
        isAnonymous: false,
        profile: {} as UserProfile,
      },
    });

    expect(result).toEqual(
      expect.objectContaining({
        success: false,
        code: 'sessionInvalid',
      }),
    );
    expect(roomService.handlePlayerReconnection).not.toHaveBeenCalled();
  });

  describe('when an old session link points at a seat COM has taken over', () => {
    const comRoomPlayer = {
      seatId: asSeatId('seat-1'),
      socketId: '',
      name: 'COM',
      hand: [],
      team: 0 as const,
      isCOM: true,
      isReady: true,
      isHost: false,
      isPasser: false,
      joinedAt: new Date(),
    };
    const authenticatedUser = {
      id: 'user-1',
      email: 'user@example.com',
      isAnonymous: false,
      profile: {} as UserProfile,
    };

    const setUp = (status: RoomStatus, gamePhase: 'play' | 'waiting') => {
      const roomGameState = {
        findSessionUserByUserId: jest
          .fn()
          .mockReturnValue({ seatId: 'seat-1', userId: 'user-1' }),
        findPlayerByActorId: jest.fn().mockReturnValue({
          seatId: asSeatId('seat-1'),
          name: 'COM',
          team: 0,
          hand: ['A♠'],
          isCOM: true,
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
        }),
        getState: () => ({ players: [], gamePhase }),
      };
      const roomService = {
        getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
        getRoom: jest.fn().mockResolvedValue({
          id: 'room-1',
          hostSeatId: asSeatId('seat-2'),
          status,
          players: [comRoomPlayer],
        }),
        initCOMPlaceholders: jest.fn().mockResolvedValue(undefined),
        handlePlayerReconnection: jest.fn(),
      } as Partial<IRoomService> as IRoomService;
      const membershipService = {
        claim: jest.fn().mockResolvedValue({ result: 'claimed' }),
      } as unknown as RoomMembershipService;
      const useCase = new ReconnectionUseCase(
        roomService,
        { upsertSessionUser: jest.fn() } as unknown as IGameStateService,
        membershipService,
      );
      return { useCase, roomService, membershipService };
    };

    it.each([
      ['an active game', RoomStatus.PLAYING, 'play'] as const,
      ['a waiting room', RoomStatus.WAITING, 'waiting'] as const,
    ])(
      'rejects the reconnect in %s without claiming a membership',
      async (_label, status, gamePhase) => {
        const { useCase, roomService, membershipService } = setUp(
          status,
          gamePhase,
        );

        const result = await useCase.execute({
          roomId: 'room-1',
          socketId: 'socket-new',
          authenticatedUser,
        });

        expect(result).toEqual(
          expect.objectContaining({ success: false, code: 'sessionInvalid' }),
        );
        expect(membershipService.claim).not.toHaveBeenCalled();
        expect(roomService.handlePlayerReconnection).not.toHaveBeenCalled();
      },
    );

    it('reports a finished game the user left as ended, as when it was deleted', async () => {
      const { useCase, roomService, membershipService } = setUp(
        RoomStatus.FINISHED,
        'play',
      );

      const result = await useCase.execute({
        roomId: 'room-1',
        socketId: 'socket-new',
        authenticatedUser,
      });

      expect(result).toEqual(
        expect.objectContaining({ success: false, code: 'roomUnavailable' }),
      );
      expect(membershipService.claim).not.toHaveBeenCalled();
      expect(roomService.handlePlayerReconnection).not.toHaveBeenCalled();
    });
  });

  it('restores a finished pro-mode game snapshot before room cleanup', async () => {
    const room = {
      id: 'room-finished',
      hostSeatId: asSeatId('seat-1'),
      status: RoomStatus.FINISHED,
      settings: { gameMode: 'pro', teamNames: undefined },
      players: [
        {
          seatId: asSeatId('seat-1'),
          socketId: '',
          userId: 'user-1',
          isAuthenticated: true,
          name: 'User 1',
          hand: ['A♠'],
          team: 0 as const,
          isReady: true,
          isHost: true,
          isPasser: false,
          joinedAt: new Date(),
        },
      ],
    };
    const state = {
      players: [
        {
          seatId: asSeatId('seat-1'),
          name: 'User 1',
          team: 0 as const,
          hand: ['A♠'],
          isPasser: false,
        },
      ],
      gamePhase: 'play' as const,
      currentSeatId: asSeatId('seat-1'),
      blowState: {
        declarations: [],
        actionHistory: [],
        currentTrump: null,
        currentHighestDeclaration: null,
        lastPasserSeatId: null,
        isRoundCancelled: false,
        currentBlowIndex: 0,
      },
      playState: {
        currentField: null,
        negriCard: null,
        negriSeatId: null,
        neguri: {},
        fields: [],
        openDeclared: true,
        openDeclarerSeatId: asSeatId('seat-1'),
        openResolved: true,
        revealedHands: { 'seat-1': ['A♠'] },
        chomboViolations: [],
      },
      teamScores: { 0: { play: 5, total: 5 }, 1: { play: 0, total: 0 } },
      pointsToWin: 5,
      gameOver: {
        winner: 'Team 0',
        winningTeam: 0 as const,
        finalScores: { 0: { play: 5, total: 5 }, 1: { play: 0, total: 0 } },
      },
    };
    const roomGameState = {
      getState: jest.fn(() => state),
      findSessionUserByUserId: jest.fn(),
      findSessionUserBySeatId: jest.fn(),
      findPlayerByActorId: jest.fn(),
    };
    const roomService = {
      getRoom: jest.fn().mockResolvedValue(room),
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      handlePlayerReconnection: jest.fn().mockResolvedValue({ success: true }),
      listRooms: jest.fn().mockResolvedValue([]),
    } as Partial<IRoomService> as IRoomService;
    const useCase = new ReconnectionUseCase(
      roomService,
      { upsertSessionUser: jest.fn() } as unknown as IGameStateService,
      createRoomMembershipService(),
    );

    const result = await useCase.execute({
      roomId: 'room-finished',
      socketId: 'socket-new',
      authenticatedUser: {
        id: 'user-1',
        email: 'user@example.com',
        isAnonymous: false,
        profile: {} as UserProfile,
      },
    });

    expect(result).toMatchObject({
      success: true,
      mode: 'active-game',
      gameState: expect.objectContaining({
        gameMode: 'pro',
        openDeclared: true,
        openResolved: true,
        revealedHands: { 'seat-1': ['A♠'] },
      }) as GameStatePayload,
    });
  });
});
