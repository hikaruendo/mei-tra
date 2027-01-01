import { DisconnectGatewayEffectsService } from '../disconnect-gateway-effects.service';
import { IRoomService } from '../interfaces/room-service.interface';
import { RoomMembershipService } from '../room-membership.service';
import { asSeatId } from '../../types/identity.types';
import type { RoomSyncPayload } from '@contracts/room';

const membershipServiceStub = (
  overrides: Partial<RoomMembershipService> = {},
): RoomMembershipService =>
  ({
    markDisconnected: jest.fn(),
    startDisconnectTimeout: jest.fn(),
    finishDisconnectTimeout: jest.fn(),
    ...overrides,
  }) as unknown as RoomMembershipService;

describe('DisconnectGatewayEffectsService', () => {
  it('ignores disconnect cleanup after the room has been deleted', async () => {
    const roomService = {
      getRoom: jest.fn().mockResolvedValue(null),
      getRoomGameState: jest.fn(),
    } as unknown as IRoomService;
    const service = new DisconnectGatewayEffectsService(
      roomService,
      {} as never,
      membershipServiceStub(),
    );

    const result = await service.prepareDisconnect({
      roomId: 'deleted-room',
      socketId: 'socket-1',
    });

    expect(result).toBeNull();
    expect(roomService.getRoomGameState).not.toHaveBeenCalled();
  });

  it('reassigns host and emits disconnect events', async () => {
    const state = {
      players: [
        {
          seatId: asSeatId('player-1'),
          name: 'Host',
          hand: [],
          team: 0,
          isPasser: false,
        },
      ],
      gamePhase: 'play' as const,
    };
    const roomGameState = {
      getState: jest.fn(() => state),
      saveState: jest.fn().mockResolvedValue(undefined),
      findSessionUserBySocketId: jest.fn(() => ({
        socketId: 'socket-1',
        seatId: asSeatId('player-1'),
        name: 'Host',
        userId: 'user-1',
        isAuthenticated: true,
      })),
      applyPlayerConnectionState: jest.fn(),
      getPlayerConnectionState: jest.fn(() => ({
        socketId: 'socket-1',
        userId: 'user-1',
        isAuthenticated: true,
      })),
      getTransportPlayers: jest.fn(() => [{ seatId: asSeatId('player-1') }]),
      setDisconnectTimeout: jest.fn(),
    };
    const initialRoom = {
      id: 'room-1',
      name: 'Room 1',
      status: 'playing',
      hostSeatId: asSeatId('player-1'),
      maxPlayers: 4,
      players: [
        {
          seatId: asSeatId('player-1'),
          name: 'Host',
          isCOM: false,
          socketId: 'socket-1',
          team: 0,
          isReady: true,
          isHost: true,
          joinedAt: new Date(),
        },
        {
          seatId: asSeatId('player-2'),
          name: 'Other',
          isCOM: false,
          socketId: 'socket-2',
          team: 1,
          isReady: true,
          isHost: false,
          joinedAt: new Date(),
        },
      ],
      createdAt: new Date(),
      updatedAt: new Date(),
      pointsToWin: 7,
    };
    const updatedRoom = {
      ...initialRoom,
      hostSeatId: asSeatId('player-2'),
      players: initialRoom.players.map((player) => ({
        ...player,
        isHost: player.seatId === 'player-2',
      })),
    };
    const roomService = {
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      getRoom: jest
        .fn()
        .mockResolvedValueOnce(initialRoom)
        .mockResolvedValueOnce(updatedRoom),
      updatePlayerInRoom: jest.fn().mockResolvedValue(updatedRoom),
      listRooms: jest.fn().mockResolvedValue([updatedRoom]),
    } as unknown as IRoomService;
    const roomUpdateGatewayEffectsService = {
      buildRoomEvents: jest.fn().mockResolvedValue([
        {
          scope: 'room',
          roomId: 'room-1',
          event: 'room-sync',
          payload: {
            room: updatedRoom,
            players: [{ seatId: asSeatId('player-1') }],
          },
        },
      ]),
      buildRoomsListEvent: jest.fn(({ rooms }: { rooms: unknown[] }) => ({
        scope: 'all',
        event: 'rooms-list',
        payload: rooms,
      })),
      buildPlayersEvent: jest.fn(({ players }: { players: unknown[] }) => ({
        scope: 'room',
        roomId: 'room-1',
        event: 'update-players',
        payload: players,
      })),
    };

    const service = new DisconnectGatewayEffectsService(
      roomService,
      roomUpdateGatewayEffectsService as never,
      membershipServiceStub({
        markDisconnected: jest.fn().mockResolvedValue({
          userId: 'user-1',
          roomId: 'room-1',
          seatId: asSeatId('player-1'),
          status: 'disconnected',
          membershipVersion: 3,
          transitionId: 'transition-disconnect',
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSeenAt: new Date(),
        }),
      }),
    );

    const result = await service.prepareDisconnect({
      roomId: 'room-1',
      socketId: 'socket-1',
      displayName: 'Host Display',
    });

    expect(result?.seatId).toBe('player-1');
    expect(result?.timeoutMode).toBe('convert-to-com');
    expect(roomGameState.applyPlayerConnectionState).toHaveBeenCalledWith(
      'player-1',
      { socketId: '' },
    );
    expect(roomService.updatePlayerInRoom).toHaveBeenCalledWith(
      'room-1',
      'player-1',
      { socketId: '' },
    );
    expect(result?.events.map((event) => event.event)).toEqual(
      expect.arrayContaining(['room-sync', 'rooms-list']),
    );
    const roomSyncEvent = result?.events.find(
      (event) => event.event === 'room-sync',
    );
    const roomsListEvent = result?.events.find(
      (event) => event.event === 'rooms-list',
    );
    expect((roomSyncEvent?.payload as RoomSyncPayload).room).toEqual(
      updatedRoom,
    );
    expect(roomsListEvent?.payload).toEqual([updatedRoom]);
    expect(
      roomUpdateGatewayEffectsService.buildRoomsListEvent,
    ).toHaveBeenCalledWith({
      rooms: [updatedRoom],
      scope: 'all',
    });
    const disconnectEvent = result?.events.find(
      (event) => event.event === 'player-disconnected',
    );
    expect(
      result?.events.find((event) => event.event === 'player-left'),
    ).toEqual(expect.objectContaining({ excludeUserId: 'user-1' }));
    expect(disconnectEvent).toEqual(
      expect.objectContaining({
        excludeUserId: 'user-1',
        payload: {
          seatId: 'player-1',
          playerName: 'Host Display',
          roomId: 'room-1',
        },
      }),
    );
  });

  it('hands the host to a connected player rather than an offline one', async () => {
    const sockets: Record<string, string> = {
      'player-1': 'socket-1',
      'player-2': '',
      'player-3': 'socket-3',
    };
    const roomGameState = {
      getState: jest.fn(() => ({
        players: [{ seatId: asSeatId('player-1'), name: 'Host', hand: [] }],
        gamePhase: 'round-end',
      })),
      findSessionUserBySocketId: jest.fn(() => ({
        socketId: 'socket-1',
        seatId: asSeatId('player-1'),
        name: 'Host',
      })),
      applyPlayerConnectionState: jest.fn(),
      getPlayerConnectionState: jest.fn((seatId: string) => ({
        socketId: sockets[seatId],
      })),
      getTransportPlayers: jest.fn(() => []),
    };
    const seat = (seatId: string) => ({
      seatId: asSeatId(seatId),
      socketId: sockets[seatId],
      name: seatId,
      isCOM: false,
      team: 0,
      isReady: true,
      isHost: seatId === 'player-1',
      joinedAt: new Date(),
    });
    const room = {
      id: 'room-1',
      status: 'playing',
      hostSeatId: asSeatId('player-1'),
      // The offline player sits first, which the old first-human rule picked.
      players: [seat('player-1'), seat('player-2'), seat('player-3')],
    };
    const roomService = {
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      getRoom: jest.fn().mockResolvedValue(room),
      updatePlayerInRoom: jest.fn().mockResolvedValue(room),
      listRooms: jest.fn().mockResolvedValue([room]),
    } as unknown as IRoomService;
    const service = new DisconnectGatewayEffectsService(
      roomService,
      {
        buildRoomEvents: jest.fn().mockResolvedValue([]),
        buildRoomsListEvent: jest.fn(() => ({ event: 'rooms-list' })),
        buildPlayersEvent: jest.fn(() => ({ event: 'update-players' })),
      } as never,
      membershipServiceStub(),
    );

    await service.prepareDisconnect({ roomId: 'room-1', socketId: 'socket-1' });

    expect(roomService.updatePlayerInRoom).toHaveBeenCalledWith(
      'room-1',
      'player-1',
      { socketId: '' },
    );

    // Someone other than the host disconnecting mid-game updates the lobby too.
    room.hostSeatId = asSeatId('player-3');
    const guest = await service.prepareDisconnect({
      roomId: 'room-1',
      socketId: 'socket-1',
    });
    expect(guest?.events).toContainEqual({ event: 'rooms-list' });

    // The caller schedules the seat's timeout, so a failed refresh is dropped.
    jest
      .mocked(roomService.listRooms)
      .mockRejectedValueOnce(new Error('database unavailable'));
    const withoutLobby = await service.prepareDisconnect({
      roomId: 'room-1',
      socketId: 'socket-1',
    });
    expect(withoutLobby).not.toBeNull();
    expect(withoutLobby?.events).not.toContainEqual({ event: 'rooms-list' });
  });

  it('keeps a disconnected round-end seat available for host transfer', () => {
    const service = new DisconnectGatewayEffectsService(
      {} as IRoomService,
      {} as never,
      membershipServiceStub(),
    );
    expect(
      (
        service as unknown as {
          resolveTimeoutMode: (phase: 'round-end') => string;
        }
      ).resolveTimeoutMode('round-end'),
    ).toBe('convert-to-com');
  });

  it('converts lobby players to vacant COM seats on disconnect timeout', async () => {
    const roomGameState = {
      getPlayerConnectionState: jest.fn(() => ({ socketId: '' })),
      getState: jest.fn(() => ({ players: [] })),
    };
    const roomService = {
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      getRoom: jest.fn().mockResolvedValue({ id: 'room-1' }),
      leaveRoom: jest.fn().mockResolvedValue(true),
      listRooms: jest.fn().mockResolvedValue([]),
    } as unknown as IRoomService;
    const roomUpdateGatewayEffectsService = {
      buildRoomEvents: jest.fn().mockResolvedValue([]),
      buildRoomsListEvent: jest.fn(() => ({
        scope: 'all',
        event: 'rooms-list',
        payload: [],
      })),
    };

    const service = new DisconnectGatewayEffectsService(
      roomService,
      roomUpdateGatewayEffectsService as never,
      membershipServiceStub(),
    );

    const events = await service.buildTimeoutEvents({
      roomId: 'room-1',
      seatId: asSeatId('player-1'),
      playerName: 'Player 1',
      timeoutMode: 'remove-player',
    });

    expect(roomService.leaveRoom).toHaveBeenCalledWith('room-1', 'player-1', {
      releaseMembership: false,
    });
    expect(events).toEqual([
      {
        scope: 'all',
        event: 'rooms-list',
        payload: [],
      },
    ]);
  });

  it('keeps a reconnected lobby player when an old timeout fires', async () => {
    const roomGameState = {
      getPlayerConnectionState: jest.fn(() => ({ socketId: 'socket-new' })),
    };
    const roomService = {
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      getRoom: jest.fn().mockResolvedValue({ id: 'room-1' }),
      leaveRoom: jest.fn(),
    } as unknown as IRoomService;
    const service = new DisconnectGatewayEffectsService(
      roomService,
      {} as never,
      membershipServiceStub(),
    );

    const events = await service.buildTimeoutEvents({
      roomId: 'room-1',
      seatId: asSeatId('player-1'),
      playerName: 'Player 1',
      timeoutMode: 'remove-player',
    });

    expect(events).toEqual([]);
    expect(roomService.leaveRoom).not.toHaveBeenCalled();
  });

  it('requires the player to still be disconnected before timeout conversion', async () => {
    const roomService = {
      getRoom: jest.fn().mockResolvedValue({ id: 'room-1', status: 'playing' }),
      convertPlayerToCOM: jest.fn().mockResolvedValue(false),
    } as unknown as IRoomService;
    const service = new DisconnectGatewayEffectsService(
      roomService,
      {} as never,
      membershipServiceStub(),
    );

    const events = await service.buildTimeoutEvents({
      roomId: 'room-1',
      seatId: asSeatId('player-1'),
      playerName: 'Player 1',
      timeoutMode: 'convert-to-com',
    });

    expect(events).toEqual([]);
    expect(roomService.convertPlayerToCOM).toHaveBeenCalledWith(
      'room-1',
      'player-1',
      { requireDisconnected: true, releaseMembership: false },
    );
  });

  it('ignores a stale socket disconnect after a newer socket reconnects', async () => {
    const roomGameState = {
      getState: jest.fn(() => ({
        players: [{ seatId: asSeatId('player-1'), name: 'Player 1', team: 0 }],
        gamePhase: 'play',
      })),
      findSessionUserBySocketId: jest.fn(() => ({
        socketId: 'socket-old',
        seatId: asSeatId('player-1'),
        userId: 'user-1',
        name: 'Player 1',
      })),
      getPlayerConnectionState: jest.fn(() => ({
        socketId: 'socket-new',
        userId: 'user-1',
      })),
      applyPlayerConnectionState: jest.fn(),
    };
    const roomService = {
      getRoom: jest.fn().mockResolvedValue({
        id: 'room-1',
        players: [
          {
            seatId: asSeatId('player-1'),
            userId: 'user-1',
            socketId: 'socket-new',
          },
        ],
      }),
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
    } as unknown as IRoomService;
    const markDisconnected = jest.fn();
    const service = new DisconnectGatewayEffectsService(
      roomService,
      {} as never,
      membershipServiceStub({ markDisconnected }),
    );

    const result = await service.prepareDisconnect({
      roomId: 'room-1',
      socketId: 'socket-old',
    });

    expect(result).toBeNull();
    expect(markDisconnected).not.toHaveBeenCalled();
    expect(roomGameState.applyPlayerConnectionState).not.toHaveBeenCalled();
  });

  it('ignores an old timeout after membership version changes', async () => {
    const convertPlayerToCOM = jest.fn();
    const roomService = {
      getRoom: jest.fn().mockResolvedValue({ id: 'room-1', status: 'playing' }),
      convertPlayerToCOM,
    } as unknown as IRoomService;
    const startDisconnectTimeout = jest.fn().mockResolvedValue(null);
    const finishDisconnectTimeout = jest.fn();
    const service = new DisconnectGatewayEffectsService(
      roomService,
      {} as never,
      membershipServiceStub({
        startDisconnectTimeout,
        finishDisconnectTimeout,
      }),
    );

    const events = await service.buildTimeoutEvents({
      roomId: 'room-1',
      seatId: asSeatId('player-1'),
      playerName: 'Player 1',
      timeoutMode: 'convert-to-com',
      membership: {
        userId: 'user-1',
        roomId: 'room-1',
        seatId: asSeatId('player-1'),
        status: 'disconnected',
        membershipVersion: 3,
        transitionId: 'disconnect-transition',
        createdAt: new Date(),
        updatedAt: new Date(),
        lastSeenAt: new Date(),
      },
    });

    expect(events).toEqual([]);
    expect(convertPlayerToCOM).not.toHaveBeenCalled();
    expect(finishDisconnectTimeout).not.toHaveBeenCalled();
  });

  it('finishes the timeout lease inside the atomic COM conversion', async () => {
    const movingMembership = {
      userId: 'user-1',
      roomId: 'room-1',
      seatId: asSeatId('player-1'),
      status: 'moving' as const,
      membershipVersion: 4,
      transitionId: 'timeout-transition',
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSeenAt: new Date(),
    };
    const blowState = {
      currentTrump: null,
      currentHighestDeclaration: {
        seatId: asSeatId('com-timeout'),
        trumpType: 'herz',
        numberOfPairs: 7,
        timestamp: 1,
      },
      declarations: [],
      actionHistory: [],
      lastPasserSeatId: null,
      isRoundCancelled: false,
      currentBlowIndex: 0,
    };
    const roomGameState = {
      getState: jest.fn(() => ({ players: [], blowState })),
    };
    const roomService = {
      getRoom: jest.fn().mockResolvedValue({ id: 'room-1', status: 'playing' }),
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
      convertPlayerToCOM: jest.fn().mockResolvedValue(true),
      listRooms: jest.fn().mockResolvedValue([]),
    } as unknown as IRoomService;
    const finishDisconnectTimeout = jest.fn().mockResolvedValue('completed');
    const service = new DisconnectGatewayEffectsService(
      roomService,
      {
        buildRoomEvents: jest.fn().mockResolvedValue([]),
        buildRoomsListEvent: jest.fn(() => ({
          scope: 'all',
          event: 'rooms-list',
          payload: [],
        })),
      } as never,
      membershipServiceStub({
        startDisconnectTimeout: jest.fn().mockResolvedValue(movingMembership),
        finishDisconnectTimeout,
      }),
    );

    const events = await service.buildTimeoutEvents({
      roomId: 'room-1',
      seatId: asSeatId('player-1'),
      playerName: 'Player 1',
      timeoutMode: 'convert-to-com',
      membership: { ...movingMembership, status: 'disconnected' },
    });

    expect(roomService.convertPlayerToCOM).toHaveBeenCalledWith(
      'room-1',
      'player-1',
      {
        requireDisconnected: true,
        releaseMembership: false,
        membershipMutation: {
          type: 'complete-disconnect-timeout',
          userId: 'user-1',
          expectedVersion: 4,
          transitionId: 'timeout-transition',
        },
      },
    );
    expect(finishDisconnectTimeout).not.toHaveBeenCalled();
    expect(events).toContainEqual({
      scope: 'room',
      roomId: 'room-1',
      event: 'blow-updated',
      payload: {
        declarations: [],
        actionHistory: [],
        currentHighest: {
          seatId: 'com-timeout',
          team: undefined,
          trumpType: 'herz',
          numberOfPairs: 7,
          timestamp: 1,
        },
        lastPasserSeatId: null,
      },
    });
  });
});
