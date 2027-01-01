import { Socket } from 'socket.io';
import { GameGateway } from '../game.gateway';
import { asSeatId } from '../types/identity.types';
import { RoomGameActionQueueService } from '../services/room-game-action-queue.service';

// The gateway constructor only assigns its injected dependencies to same-named
// fields, so every positional slot is filled with an inert stub and the mocks the
// tests rely on are attached by field name. This keeps the harness correct when
// new dependencies are added to the constructor.
const GATEWAY_DEPENDENCY_SLOTS = 64;

const createGateway = (): GameGateway => {
  const GatewayConstructor = GameGateway as unknown as new (
    ...dependencies: object[]
  ) => GameGateway;
  const gateway = new GatewayConstructor(
    ...Array.from({ length: GATEWAY_DEPENDENCY_SLOTS }, () => ({})),
  );

  return Object.assign(gateway, {
    connectionGatewayEffectsService: {
      findExistingControllerSocketId: jest.fn(),
      sendBackToLobby: jest.fn(),
      sendRoomPlayersBackToLobby: jest.fn(),
      sendSocketBackToLobby: jest.fn(),
      sendUserSocketsBackToLobby: jest.fn(),
    },
    spectatorGatewayEffectsService: {
      isSpectatorSocket: jest.fn().mockReturnValue(false),
      isWatchingRoom: jest.fn().mockReturnValue(false),
    },
    accountActionGateService: {
      ensureActiveSocketActor: jest.fn().mockResolvedValue({ allowed: true }),
    },
    roomGameActionQueueService: new RoomGameActionQueueService(),
  });
};

interface ActiveReconnectGatewayHarness {
  activityTracker: { incrementConnections: jest.Mock };
  authService: { getUserFromSocketToken: jest.Mock };
  reconnectionUseCase: {
    execute: jest.Mock;
    getActiveGameSnapshot: jest.Mock;
    getWaitingRoomSnapshot: jest.Mock;
  };
  joinRoomGatewayEffectsService: {
    buildRoomEntryEvents: jest.Mock;
    buildActiveReconnectEvents: jest.Mock;
  };
  connectionGatewayEffectsService: {
    findExistingControllerSocketId: jest.Mock;
    sendSocketBackToLobby: jest.Mock;
  };
  comAutoPlayRecoveryService: { trigger: jest.Mock };
  dispatchEvents: jest.Mock;
  startTurnAckMonitor: jest.Mock;
  roomService: {
    getRoom: jest.Mock;
    getRoomGameState: jest.Mock;
  };
  playerRooms: Map<string, string>;
  server: {
    sockets: { sockets: Map<string, Socket> };
  };
}

describe('GameGateway COM recovery integration', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not start COM progress from a human turn acknowledgement', async () => {
    const gateway = createGateway();
    const testGateway = gateway as unknown as {
      spectatorGatewayEffectsService: { isSpectatorSocket: jest.Mock };
      turnMonitorService: { acknowledge: jest.Mock };
      comAutoPlayRecoveryService: { trigger: jest.Mock };
    };
    const acknowledge = jest.fn().mockResolvedValue(undefined);
    const trigger = jest.fn();

    testGateway.spectatorGatewayEffectsService = {
      isSpectatorSocket: jest.fn().mockReturnValue(false),
    };
    testGateway.turnMonitorService = { acknowledge };
    testGateway.comAutoPlayRecoveryService = { trigger };

    const client = {
      id: 'socket-1',
      data: { user: { id: 'user-1' } },
    } as unknown as Socket;

    await gateway.handleTurnAck(client, { roomId: 'room-1' });

    expect(acknowledge).toHaveBeenCalledWith('room-1', 'socket-1', 'user-1');
    expect(trigger).not.toHaveBeenCalled();
  });

  it('serializes an unresponsive-player conversion with room game actions', async () => {
    const gateway = createGateway();
    const testGateway = gateway as unknown as {
      server: object;
      startTurnAckMonitor: (roomId: string, seatId: string) => Promise<void>;
      turnMonitorService: { startMonitor: jest.Mock };
      forceReplacePlayerWithCOM: jest.Mock;
      roomGameActionQueueService: RoomGameActionQueueService;
    };
    const forceReplacePlayerWithCOM = jest.fn().mockResolvedValue(true);
    const queueRun = jest.spyOn(testGateway.roomGameActionQueueService, 'run');

    testGateway.server = {};
    testGateway.forceReplacePlayerWithCOM = forceReplacePlayerWithCOM;
    testGateway.turnMonitorService = {
      startMonitor: jest.fn(
        async (
          _roomId: string,
          _seatId: string,
          _server: object,
          onTimeout: (roomId: string, seatId: string) => Promise<void>,
        ) => onTimeout('room-1', 'player-1'),
      ),
    };

    await testGateway.startTurnAckMonitor('room-1', 'player-1');

    expect(queueRun).toHaveBeenCalledWith('room-1', expect.any(Function));
    expect(forceReplacePlayerWithCOM).toHaveBeenCalledWith(
      'room-1',
      'player-1',
      'Player became unresponsive during their turn - converted to COM',
    );
  });

  it('serializes a room join that may reclaim a COM seat', async () => {
    const gateway = createGateway();
    const testGateway = gateway as unknown as {
      activityTracker: { recordActivity: jest.Mock };
      rejectInactiveMutatingAction: jest.Mock;
      spectatorGatewayEffectsService: {
        leaveCurrentRoom: jest.Mock;
      };
      connectionGatewayEffectsService: {
        findExistingControllerSocketId: jest.Mock;
      };
      joinRoomUseCase: { execute: jest.Mock };
      roomGameActionQueueService: RoomGameActionQueueService;
      playerRooms: Map<string, string>;
      server: object;
    };
    const execute = jest.fn().mockResolvedValue({
      success: false,
      errorMessage: 'join stopped for test',
    });
    const queueRun = jest.spyOn(testGateway.roomGameActionQueueService, 'run');

    testGateway.activityTracker = { recordActivity: jest.fn() };
    testGateway.rejectInactiveMutatingAction = jest
      .fn()
      .mockResolvedValue(false);
    testGateway.spectatorGatewayEffectsService = {
      leaveCurrentRoom: jest.fn().mockResolvedValue(undefined),
    };
    testGateway.connectionGatewayEffectsService = {
      findExistingControllerSocketId: jest.fn().mockResolvedValue(null),
    };
    testGateway.joinRoomUseCase = { execute };
    testGateway.playerRooms = new Map();
    testGateway.server = {};

    const client = {
      id: 'socket-1',
      data: { user: { id: 'user-1' } },
      emit: jest.fn(),
    } as unknown as Socket;

    await gateway.handleJoinRoom(client, { roomId: 'room-1' });

    expect(queueRun).toHaveBeenCalledWith('room-1', expect.any(Function));
    expect(execute).toHaveBeenCalledWith({
      socketId: 'socket-1',
      targetRoomId: 'room-1',
      currentRoomId: undefined,
      authenticatedUser: { id: 'user-1' },
    });
  });

  it.each([
    {
      action: 'declare blow',
      configure: (gateway: GameGateway, execute: jest.Mock) => {
        const testGateway = gateway as unknown as {
          declareBlowUseCase: { execute: jest.Mock };
        };
        testGateway.declareBlowUseCase = { execute };
      },
      invoke: (gateway: GameGateway, client: Socket) =>
        gateway.handleDeclareBlow(client, {
          roomId: 'room-1',
          declaration: { trumpType: 'tra', numberOfPairs: 1 },
        }),
    },
    {
      action: 'pass blow',
      configure: (gateway: GameGateway, execute: jest.Mock) => {
        const testGateway = gateway as unknown as {
          passBlowUseCase: { execute: jest.Mock };
        };
        testGateway.passBlowUseCase = { execute };
      },
      invoke: (gateway: GameGateway, client: Socket) =>
        gateway.handlePassBlow(client, { roomId: 'room-1' }),
    },
  ])(
    'holds COM recovery until delayed events finish after $action',
    async ({ configure, invoke }) => {
      const gateway = createGateway();
      const delayedEvents = [
        {
          scope: 'room' as const,
          roomId: 'room-1',
          event: 'update-phase',
          payload: { phase: 'play' },
          delayMs: 3_000,
        },
      ];
      const execute = jest.fn().mockResolvedValue({
        success: true,
        events: [],
        delayedEvents,
      });
      const trigger = jest.fn();
      const triggerAfterDelay = jest.fn();
      const testGateway = gateway as unknown as {
        activityTracker: { recordActivity: jest.Mock };
        spectatorGatewayEffectsService: { rejectAction: jest.Mock };
        dispatchEvents: jest.Mock;
        comAutoPlayRecoveryService: {
          trigger: jest.Mock;
          triggerAfterDelay: jest.Mock;
        };
      };

      configure(gateway, execute);
      testGateway.activityTracker = { recordActivity: jest.fn() };
      testGateway.spectatorGatewayEffectsService = {
        rejectAction: jest.fn().mockReturnValue(false),
      };
      testGateway.dispatchEvents = jest.fn();
      testGateway.comAutoPlayRecoveryService = {
        trigger,
        triggerAfterDelay,
      };

      const client = {
        id: 'socket-1',
        data: { user: { id: 'user-1' } },
        emit: jest.fn(),
      } as unknown as Socket;

      await invoke(gateway, client);

      expect(triggerAfterDelay).toHaveBeenCalledWith(
        'room-1',
        expect.anything(),
        3_100,
      );
      expect(trigger).not.toHaveBeenCalled();
    },
  );

  it('delegates COM recovery after an active-game reconnection', async () => {
    const gateway = createGateway();
    const testGateway = gateway as unknown as ActiveReconnectGatewayHarness;
    const startTurnAckMonitor = jest.fn().mockResolvedValue(undefined);
    const triggerRecovery = jest.fn();
    const queueRun = jest.spyOn(
      (
        testGateway as unknown as {
          roomGameActionQueueService: RoomGameActionQueueService;
        }
      ).roomGameActionQueueService,
      'run',
    );
    const previousSocket = {
      id: 'socket-old',
      data: {
        user: {
          id: 'user-1',
          email: 'user@example.com',
          profile: { displayName: 'User 1' },
        },
      },
      leave: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn(),
    } as unknown as Socket;
    const authenticatedUser = {
      id: 'user-1',
      email: 'user@example.com',
      profile: { displayName: 'User 1' },
    };

    testGateway.activityTracker = {
      incrementConnections: jest.fn(),
    };
    testGateway.authService = {
      getUserFromSocketToken: jest.fn().mockResolvedValue(authenticatedUser),
    };
    testGateway.reconnectionUseCase = {
      execute: jest.fn().mockResolvedValue({
        success: true,
        mode: 'active-game',
        roomId: 'room-1',
        roomsList: [],
        room: { id: 'room-1', players: [] },
        selfSeatId: 'user-1',
        reconnectToken: 'user-1',
        currentTurnSeatId: 'com-1',
        gameState: { players: [], gamePhase: 'play' },
      }),
      getActiveGameSnapshot: jest.fn(),
      getWaitingRoomSnapshot: jest.fn(),
    };
    testGateway.joinRoomGatewayEffectsService = {
      buildRoomEntryEvents: jest.fn(),
      buildActiveReconnectEvents: jest.fn().mockResolvedValue([]),
    };
    testGateway.comAutoPlayRecoveryService = { trigger: triggerRecovery };
    testGateway.dispatchEvents = jest.fn();
    testGateway.startTurnAckMonitor = startTurnAckMonitor;
    testGateway.connectionGatewayEffectsService = {
      findExistingControllerSocketId: jest.fn().mockResolvedValue('socket-old'),
      sendSocketBackToLobby: jest.fn(
        async ({
          server,
          playerRooms,
          socketId,
          roomId,
        }: {
          server: { sockets: { sockets: Map<string, Socket> } };
          playerRooms: Map<string, string>;
          socketId: string;
          roomId: string;
        }) => {
          playerRooms.delete(socketId);
          const socket = server.sockets.sockets.get(socketId);
          if (socket) {
            await socket.leave(roomId);
            socket.emit('back-to-lobby');
          }
        },
      ),
    };
    testGateway.playerRooms = new Map([['socket-old', 'room-1']]);
    testGateway.server = {
      sockets: { sockets: new Map([['socket-old', previousSocket]]) },
    };

    const client = {
      id: 'socket-1',
      handshake: { auth: { token: 'token', roomId: 'room-1' } },
      data: {},
      join: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn(),
      disconnect: jest.fn(),
    } as unknown as Socket;

    await gateway.handleConnection(client);

    expect(queueRun).toHaveBeenCalledWith('room-1', expect.any(Function));
    expect(startTurnAckMonitor).toHaveBeenCalledWith('room-1', 'com-1');
    expect(triggerRecovery).toHaveBeenCalledWith('room-1', expect.anything());
    expect(previousSocket.leave).toHaveBeenCalledWith('room-1');
    expect(previousSocket.emit).toHaveBeenCalledWith('back-to-lobby');
    expect(testGateway.playerRooms.has('socket-old')).toBe(false);
  });

  it('delegates COM recovery after disconnect timeout converts the current player to COM', async () => {
    jest.useFakeTimers();

    const gateway = createGateway();
    const testGateway = gateway as unknown as {
      activityTracker: { decrementConnections: jest.Mock };
      spectatorGatewayEffectsService: { handleDisconnect: jest.Mock };
      disconnectGatewayEffectsService: {
        prepareDisconnect: jest.Mock;
        buildTimeoutEvents: jest.Mock;
      };
      turnMonitorService: { isMonitoringPlayer: jest.Mock };
      clearTurnAckMonitor: jest.Mock;
      dispatchEvents: jest.Mock;
      comAutoPlayRecoveryService: { trigger: jest.Mock };
      playerRooms: Map<string, string>;
    };
    const triggerRecovery = jest.fn();
    const roomGameState = {
      setDisconnectTimeout: jest.fn(),
    };

    testGateway.activityTracker = { decrementConnections: jest.fn() };
    testGateway.spectatorGatewayEffectsService = {
      handleDisconnect: jest.fn().mockResolvedValue(false),
    };
    testGateway.disconnectGatewayEffectsService = {
      prepareDisconnect: jest.fn().mockResolvedValue({
        seatId: 'player-1',
        playerName: 'Player 1',
        roomGameState,
        timeoutMode: 'convert-to-com',
        membership: null,
        events: [],
      }),
      buildTimeoutEvents: jest.fn().mockResolvedValue([
        {
          scope: 'room',
          roomId: 'room-1',
          event: 'player-converted-to-com',
          payload: { seatId: 'player-1' },
        },
      ]),
    };
    testGateway.turnMonitorService = {
      isMonitoringPlayer: jest.fn().mockReturnValue(false),
    };
    testGateway.clearTurnAckMonitor = jest.fn();
    testGateway.dispatchEvents = jest.fn();
    testGateway.comAutoPlayRecoveryService = { trigger: triggerRecovery };
    testGateway.playerRooms = new Map([['socket-1', 'room-1']]);

    const client = {
      id: 'socket-1',
      data: { user: { profile: { displayName: 'Player 1' } } },
      leave: jest.fn().mockResolvedValue(undefined),
    } as unknown as Socket;

    await gateway.handleDisconnect(client);
    await jest.advanceTimersByTimeAsync(2 * 60 * 1000);

    expect(
      testGateway.disconnectGatewayEffectsService.buildTimeoutEvents,
    ).toHaveBeenCalledWith({
      roomId: 'room-1',
      seatId: 'player-1',
      playerName: 'Player 1',
      timeoutMode: 'convert-to-com',
      membership: null,
    });
    expect(triggerRecovery).toHaveBeenCalledWith('room-1', expect.anything());
  });

  it('returns an active-game snapshot without reconnect side effects', async () => {
    const gateway = createGateway();
    const testGateway = gateway as unknown as ActiveReconnectGatewayHarness;
    const authenticatedUser = {
      id: 'user-1',
      email: 'user@example.com',
      profile: { displayName: 'User 1' },
    };
    const gameState = {
      players: [],
      gamePhase: 'blow',
      currentTurn: 'player-2',
    };

    testGateway.reconnectionUseCase = {
      execute: jest.fn(),
      getActiveGameSnapshot: jest.fn().mockResolvedValue({
        selfSeatId: 'user-1',
        reconnectToken: 'player-1',
        currentTurnSeatId: 'player-2',
        gameState,
      }),
      getWaitingRoomSnapshot: jest.fn(),
    };
    testGateway.connectionGatewayEffectsService = {
      findExistingControllerSocketId: jest.fn().mockResolvedValue(null),
      sendSocketBackToLobby: jest.fn(),
    };
    testGateway.joinRoomGatewayEffectsService = {
      buildRoomEntryEvents: jest.fn(),
      buildActiveReconnectEvents: jest.fn().mockResolvedValue([]),
    };
    testGateway.startTurnAckMonitor = jest.fn().mockResolvedValue(undefined);
    testGateway.dispatchEvents = jest.fn();
    testGateway.comAutoPlayRecoveryService = { trigger: jest.fn() };
    testGateway.playerRooms = new Map();

    const client = {
      id: 'socket-1',
      handshake: { auth: { token: 'token' } },
      data: { user: authenticatedUser },
      join: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn(),
    } as unknown as Socket;

    await gateway.handleSyncGameState(client, { roomId: 'room-1' });

    expect(
      testGateway.reconnectionUseCase.getActiveGameSnapshot,
    ).toHaveBeenCalledWith({
      roomId: 'room-1',
      authenticatedUser,
    });
    expect(testGateway.reconnectionUseCase.execute).not.toHaveBeenCalled();
    expect(
      testGateway.reconnectionUseCase.getWaitingRoomSnapshot,
    ).not.toHaveBeenCalled();
    expect(client.join).toHaveBeenCalledWith('room-1');
    expect(client.emit).toHaveBeenCalledWith('game-state', gameState);
    expect(client.emit).toHaveBeenCalledWith('reconnect-token', 'player-1');
    expect(testGateway.startTurnAckMonitor).not.toHaveBeenCalled();
    expect(
      testGateway.joinRoomGatewayEffectsService.buildActiveReconnectEvents,
    ).not.toHaveBeenCalled();
    expect(
      testGateway.comAutoPlayRecoveryService.trigger,
    ).not.toHaveBeenCalled();
  });

  it('returns a waiting-room snapshot without reconnect side effects', async () => {
    const gateway = createGateway();
    const testGateway = gateway as unknown as ActiveReconnectGatewayHarness;
    const authenticatedUser = {
      id: 'user-1',
      email: 'user@example.com',
      profile: { displayName: 'User 1' },
    };
    const room = {
      id: 'room-1',
      status: 'waiting',
      players: [],
    };
    const roomEntryEvents = [
      {
        scope: 'socket' as const,
        socketId: 'socket-1',
        event: 'room-sync',
        payload: room,
      },
    ];

    const waitingRoomSnapshot = {
      roomId: 'room-1',
      roomsList: [],
      room,
      selfSeatId: asSeatId('seat-1'),
      selfName: 'User 1',
      selfTeam: 0,
      isHost: true,
    };

    testGateway.reconnectionUseCase = {
      execute: jest.fn(),
      getActiveGameSnapshot: jest.fn().mockResolvedValue(null),
      getWaitingRoomSnapshot: jest.fn(),
    };
    testGateway.connectionGatewayEffectsService = {
      findExistingControllerSocketId: jest.fn().mockResolvedValue(null),
      sendSocketBackToLobby: jest.fn(),
    };
    testGateway.joinRoomGatewayEffectsService = {
      buildRoomEntryEvents: jest.fn().mockResolvedValue(roomEntryEvents),
      buildActiveReconnectEvents: jest.fn(),
    };
    testGateway.dispatchEvents = jest.fn();
    testGateway.playerRooms = new Map();

    const client = {
      id: 'socket-1',
      data: { user: authenticatedUser },
      join: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn(),
    } as unknown as Socket;

    // The room is read after the change before it and sent before the next one.
    const order: string[] = [];
    testGateway.reconnectionUseCase.getWaitingRoomSnapshot.mockImplementationOnce(
      () => {
        order.push('read');
        return Promise.resolve(waitingRoomSnapshot);
      },
    );
    testGateway.dispatchEvents.mockImplementation(() => order.push('sent'));
    const queue = (
      gateway as unknown as {
        roomGameActionQueueService: RoomGameActionQueueService;
      }
    ).roomGameActionQueueService;
    let finishEarlier = () => {};
    const earlier = queue.run(
      'room-1',
      () =>
        new Promise<void>((resolve) => {
          finishEarlier = () => {
            order.push('earlier change');
            resolve();
          };
        }),
    );
    const sync = gateway.handleSyncGameState(client, { roomId: 'room-1' });
    await new Promise(setImmediate);
    const later = queue.run('room-1', () => {
      order.push('later change');
      return Promise.resolve();
    });
    finishEarlier();
    await Promise.all([earlier, sync, later]);
    expect(order).toEqual(['earlier change', 'read', 'sent', 'later change']);

    expect(
      testGateway.joinRoomGatewayEffectsService.buildRoomEntryEvents,
    ).toHaveBeenCalledWith({
      clientId: 'socket-1',
      room,
      selfPlayer: {
        seatId: asSeatId('seat-1'),
        name: 'User 1',
        team: 0,
      },
      isHost: true,
      roomStatus: 'waiting',
      roomsList: [],
      roomsListScope: 'socket',
    });
    expect(testGateway.dispatchEvents).toHaveBeenCalledWith(roomEntryEvents);
    expect(testGateway.playerRooms.get('socket-1')).toBe('room-1');
    expect(testGateway.reconnectionUseCase.execute).not.toHaveBeenCalled();
    expect(
      testGateway.reconnectionUseCase.getWaitingRoomSnapshot,
    ).toHaveBeenCalledWith({ roomId: 'room-1', authenticatedUser });
    expect(client.emit).not.toHaveBeenCalledWith(
      'game-state',
      expect.anything(),
    );
  });

  describe('sync-game-state without a seat', () => {
    type SyncHarness = ActiveReconnectGatewayHarness & {
      spectatorGatewayEffectsService: {
        isSpectatorSocket: jest.Mock;
        isWatchingRoom: jest.Mock;
      };
      watchRoomUseCase: { buildSnapshot: jest.Mock };
    };

    const setUp = () => {
      const gateway = createGateway();
      const testGateway = gateway as unknown as SyncHarness;
      testGateway.reconnectionUseCase = {
        execute: jest.fn(),
        getActiveGameSnapshot: jest.fn().mockResolvedValue(null),
        getWaitingRoomSnapshot: jest.fn().mockResolvedValue(null),
      };
      testGateway.watchRoomUseCase = { buildSnapshot: jest.fn() };
      testGateway.playerRooms = new Map();
      const client = {
        id: 'socket-1',
        data: { user: { id: 'user-1' } },
        join: jest.fn().mockResolvedValue(undefined),
        emit: jest.fn(),
      } as unknown as Socket;
      return { gateway, testGateway, client };
    };

    it('sends the socket back to the lobby and drops its binding to that room', async () => {
      const { gateway, testGateway, client } = setUp();
      testGateway.playerRooms.set('socket-1', 'room-1');

      await gateway.handleSyncGameState(client, { roomId: 'room-1' });

      expect(
        testGateway.connectionGatewayEffectsService.sendSocketBackToLobby,
      ).toHaveBeenCalledWith({
        server: testGateway.server,
        playerRooms: testGateway.playerRooms,
        socketId: 'socket-1',
        roomId: 'room-1',
      });
      expect(client.join).not.toHaveBeenCalled();
    });

    it('returns to a game that started while the sync waited for its turn', async () => {
      const { gateway, testGateway, client } = setUp();
      const gameState = { players: [] };
      testGateway.reconnectionUseCase.getActiveGameSnapshot
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ gameState, reconnectToken: 'seat-1' });

      await gateway.handleSyncGameState(client, { roomId: 'room-1' });

      expect(client.emit).toHaveBeenCalledWith('game-state', gameState);
      expect(client.join).toHaveBeenCalledWith('room-1');
      expect(
        testGateway.connectionGatewayEffectsService.sendSocketBackToLobby,
      ).not.toHaveBeenCalled();
    });

    it('leaves a socket that has since entered another room alone', async () => {
      const { gateway, testGateway, client } = setUp();
      testGateway.playerRooms.set('socket-1', 'room-2');

      await gateway.handleSyncGameState(client, { roomId: 'room-1' });

      expect(
        testGateway.connectionGatewayEffectsService.sendSocketBackToLobby,
      ).not.toHaveBeenCalled();
      expect(testGateway.playerRooms.get('socket-1')).toBe('room-2');
    });

    it('leaves a spectator of another room alone', async () => {
      const { gateway, testGateway, client } = setUp();
      testGateway.spectatorGatewayEffectsService.isSpectatorSocket.mockReturnValue(
        true,
      );

      await gateway.handleSyncGameState(client, { roomId: 'room-1' });

      expect(
        testGateway.connectionGatewayEffectsService.sendSocketBackToLobby,
      ).not.toHaveBeenCalled();
    });

    it('answers a spectator of the room with the spectator view, not a seat', async () => {
      const { gateway, testGateway, client } = setUp();
      const spectatorSnapshot = { players: [], isSpectator: true };
      testGateway.spectatorGatewayEffectsService.isWatchingRoom.mockReturnValue(
        true,
      );
      testGateway.watchRoomUseCase.buildSnapshot.mockResolvedValue(
        spectatorSnapshot,
      );

      await gateway.handleSyncGameState(client, { roomId: 'room-1' });

      expect(
        testGateway.spectatorGatewayEffectsService.isWatchingRoom,
      ).toHaveBeenCalledWith('socket-1', 'room-1');
      expect(client.emit).toHaveBeenCalledWith('game-state', spectatorSnapshot);
      expect(
        testGateway.reconnectionUseCase.getActiveGameSnapshot,
      ).not.toHaveBeenCalled();
      expect(testGateway.playerRooms.has('socket-1')).toBe(false);
      expect(
        testGateway.connectionGatewayEffectsService.sendSocketBackToLobby,
      ).not.toHaveBeenCalled();
    });
  });

  it('returns every player tab to the lobby when the room is deleted', async () => {
    const gateway = createGateway();
    const socketOne = {
      id: 'socket-1',
      data: { user: { id: 'user-1' } },
      leave: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn(),
    } as unknown as Socket;
    const socketTwo = {
      id: 'socket-2',
      leave: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn(),
    } as unknown as Socket;
    const testGateway = gateway as unknown as {
      leaveRoomUseCase: { execute: jest.Mock };
      turnMonitorService: { clearMonitor: jest.Mock };
      comAutoPlayRecoveryService: { clearRoom: jest.Mock };
      spectatorGatewayEffectsService: { sendRoomBackToLobby: jest.Mock };
      roomService: { getRoom: jest.Mock };
      connectionGatewayEffectsService: {
        sendRoomPlayersBackToLobby: jest.Mock;
      };
      playerRooms: Map<string, string>;
      server: {
        sockets: { sockets: Map<string, Socket> };
      };
      emitRoomsListToAll: jest.Mock;
    };
    testGateway.leaveRoomUseCase = {
      execute: jest.fn().mockResolvedValue({
        success: true,
        data: {
          seatId: 'seat-1',
          roomDeleted: true,
          roomsList: [],
        },
      }),
    };
    testGateway.turnMonitorService = { clearMonitor: jest.fn() };
    testGateway.comAutoPlayRecoveryService = { clearRoom: jest.fn() };
    testGateway.spectatorGatewayEffectsService = {
      sendRoomBackToLobby: jest.fn().mockResolvedValue(undefined),
    };
    testGateway.roomService = {
      getRoom: jest.fn().mockResolvedValue({
        players: [
          {
            seatId: asSeatId('seat-1'),
            userId: 'user-1',
            isCOM: false,
          },
        ],
      }),
    };
    testGateway.connectionGatewayEffectsService = {
      sendRoomPlayersBackToLobby: jest.fn(
        async ({
          server,
          playerRooms,
          roomId,
        }: {
          server: { sockets: { sockets: Map<string, Socket> } };
          playerRooms: Map<string, string>;
          roomId: string;
        }) => {
          const socketIds = Array.from(playerRooms.entries())
            .filter(([, mappedRoomId]) => mappedRoomId === roomId)
            .map(([socketId]) => socketId);
          for (const socketId of socketIds) {
            playerRooms.delete(socketId);
            const socket = server.sockets.sockets.get(socketId);
            if (socket) {
              await socket.leave(roomId);
              socket.emit('back-to-lobby');
            }
          }
        },
      ),
    };
    testGateway.playerRooms = new Map([
      ['socket-1', 'room-1'],
      ['socket-2', 'room-1'],
      ['socket-other', 'room-2'],
    ]);
    testGateway.server = {
      sockets: {
        sockets: new Map([
          ['socket-1', socketOne],
          ['socket-2', socketTwo],
        ]),
      },
    };
    testGateway.emitRoomsListToAll = jest.fn();

    await gateway.handleLeaveRoom(socketOne, {
      roomId: 'room-1',
    });

    expect(testGateway.leaveRoomUseCase.execute).toHaveBeenCalledWith({
      roomId: 'room-1',
      seatId: 'seat-1',
    });
    expect(socketOne.leave).toHaveBeenCalledWith('room-1');
    expect(socketTwo.leave).toHaveBeenCalledWith('room-1');
    expect(socketOne.emit).toHaveBeenCalledWith('back-to-lobby');
    expect(socketTwo.emit).toHaveBeenCalledWith('back-to-lobby');
    expect(testGateway.playerRooms.has('socket-1')).toBe(false);
    expect(testGateway.playerRooms.has('socket-2')).toBe(false);
    expect(testGateway.playerRooms.get('socket-other')).toBe('room-2');
  });

  it('sends spectators back to the lobby when nobody is left at a finished table', async () => {
    const gateway = createGateway();
    const leavingSocket = {
      id: 'socket-mine',
      data: { user: { id: 'user-mine' } },
      emit: jest.fn(),
    } as unknown as Socket;
    const roomsList: unknown[] = [];
    const testGateway = gateway as unknown as {
      leaveRoomUseCase: { execute: jest.Mock };
      roomService: { getRoom: jest.Mock };
      spectatorGatewayEffectsService: { sendRoomBackToLobby: jest.Mock };
      server: { to: jest.Mock };
      dispatchEvents: jest.Mock;
      emitRoomsListToAll: jest.Mock;
      queueSpectatorSnapshot: jest.Mock;
    };
    testGateway.leaveRoomUseCase = {
      execute: jest.fn().mockResolvedValue({
        success: true,
        data: {
          seatId: asSeatId('seat-mine'),
          roomDeleted: false,
          spectatorsBackToLobby: true,
          roomsList,
        },
      }),
    };
    testGateway.roomService = {
      getRoom: jest.fn().mockResolvedValue({
        players: [
          { seatId: asSeatId('seat-mine'), userId: 'user-mine', isCOM: false },
        ],
      }),
    };
    testGateway.spectatorGatewayEffectsService = {
      sendRoomBackToLobby: jest.fn().mockResolvedValue(undefined),
    };
    testGateway.server = { to: jest.fn().mockReturnValue({ emit: jest.fn() }) };
    testGateway.dispatchEvents = jest.fn();
    testGateway.emitRoomsListToAll = jest.fn();
    testGateway.queueSpectatorSnapshot = jest.fn();

    await gateway.handleLeaveRoom(leavingSocket, { roomId: 'room-1' });

    expect(
      testGateway.spectatorGatewayEffectsService.sendRoomBackToLobby,
    ).toHaveBeenCalledWith(testGateway.server, 'room-1');
    expect(testGateway.emitRoomsListToAll).toHaveBeenCalledWith(roomsList);
    expect(testGateway.queueSpectatorSnapshot).not.toHaveBeenCalled();
  });

  it('tells the remaining seats who now hosts when the host leaves mid-game', async () => {
    const gateway = createGateway();
    const leavingSocket = {
      id: 'socket-host',
      data: { user: { id: 'user-host' } },
      emit: jest.fn(),
    } as unknown as Socket;
    const remainingRoom = {
      id: 'room-1',
      hostSeatId: asSeatId('seat-p'),
      players: [],
    };
    const roomSyncEvents = [
      { scope: 'room', roomId: 'room-1', event: 'room-sync', payload: {} },
    ];
    const testGateway = gateway as unknown as {
      leaveRoomUseCase: { execute: jest.Mock };
      roomService: { getRoom: jest.Mock };
      roomUpdateGatewayEffectsService: {
        buildPlayersEvent: jest.Mock;
        buildRoomEvents: jest.Mock;
      };
      server: { to: jest.Mock };
      dispatchEvents: jest.Mock;
      emitRoomsListToAll: jest.Mock;
      queueSpectatorSnapshot: jest.Mock;
      triggerComAutoPlayIfNeeded: jest.Mock;
    };
    testGateway.leaveRoomUseCase = {
      execute: jest.fn().mockResolvedValue({
        success: true,
        data: {
          seatId: asSeatId('seat-host'),
          roomDeleted: false,
          roomsList: [],
          room: remainingRoom,
          statePlayers: [],
          updatedPlayers: [],
        },
      }),
    };
    testGateway.roomService = {
      getRoom: jest.fn().mockResolvedValue({
        players: [
          { seatId: asSeatId('seat-host'), userId: 'user-host', isCOM: false },
        ],
      }),
    };
    testGateway.roomUpdateGatewayEffectsService = {
      buildPlayersEvent: jest.fn().mockReturnValue({ event: 'update-players' }),
      buildRoomEvents: jest.fn().mockResolvedValue(roomSyncEvents),
    };
    testGateway.server = { to: jest.fn().mockReturnValue({ emit: jest.fn() }) };
    testGateway.dispatchEvents = jest.fn();
    testGateway.emitRoomsListToAll = jest.fn();
    testGateway.queueSpectatorSnapshot = jest.fn();
    testGateway.triggerComAutoPlayIfNeeded = jest.fn();

    await gateway.handleLeaveRoom(leavingSocket, { roomId: 'room-1' });

    // Web reads the host only from room-sync, so without it the new host never
    // sees the button that starts the next round.
    expect(
      testGateway.roomUpdateGatewayEffectsService.buildRoomEvents,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        room: remainingRoom,
        scope: 'room',
        roomId: 'room-1',
      }),
    );
    expect(testGateway.dispatchEvents).toHaveBeenCalledWith(roomSyncEvents);
  });

  describe('when a spectator opens a table', () => {
    const watch = async (
      status: 'playing' | 'waiting',
      seatedMeanwhile = false,
    ) => {
      const gateway = createGateway();
      const testGateway = gateway as unknown as {
        activityTracker: { recordActivity: jest.Mock };
        playerRooms: Map<string, string>;
        watchRoomUseCase: { execute: jest.Mock };
        spectatorGatewayEffectsService: { watchRoom: jest.Mock };
        triggerComAutoPlayIfNeeded: jest.Mock;
      };
      testGateway.activityTracker = { recordActivity: jest.fn() };
      testGateway.playerRooms = new Map();
      testGateway.watchRoomUseCase = {
        execute: jest.fn(() => {
          if (seatedMeanwhile) {
            testGateway.playerRooms.set('socket-watch', 'room-1');
          }
          return Promise.resolve({
            success: true,
            data: {
              room: {
                id: 'room-1',
                name: 'Room',
                hostSeatId: asSeatId('host'),
                status,
                players: [],
                settings: { password: null },
                createdAt: new Date(),
                updatedAt: new Date(),
                lastActivityAt: new Date(),
              },
              gameState: {},
            },
          });
        }),
      };
      testGateway.spectatorGatewayEffectsService = {
        watchRoom: jest.fn().mockResolvedValue(undefined),
      };
      testGateway.triggerComAutoPlayIfNeeded = jest.fn();

      const result = await gateway.handleWatchRoom(
        { id: 'socket-watch', emit: jest.fn() } as unknown as Socket,
        { roomId: 'room-1' },
      );
      return {
        result,
        trigger: testGateway.triggerComAutoPlayIfNeeded,
        watchRoom: testGateway.spectatorGatewayEffectsService.watchRoom,
      };
    };

    // A game nobody owns is driven by COM alone, and after a restart nothing
    // wakes it until someone looks.
    it('wakes COM for a game in progress', async () => {
      const { result, trigger } = await watch('playing');

      expect(result.success).toBe(true);
      expect(trigger).toHaveBeenCalledWith('room-1');
    });

    it('does not turn someone who just took a seat into a spectator', async () => {
      const { result, watchRoom } = await watch('playing', true);

      expect(result.success).toBe(false);
      expect(watchRoom).not.toHaveBeenCalled();
    });

    it('leaves a waiting room alone', async () => {
      const { trigger } = await watch('waiting');

      expect(trigger).not.toHaveBeenCalled();
    });
  });

  describe('when someone sits down at a table', () => {
    const join = async (status: 'playing' | 'waiting', success = true) => {
      const gateway = createGateway();
      const calls: string[] = [];
      const room = { id: 'room-1', status };
      const testGateway = gateway as unknown as {
        activityTracker: { recordActivity: jest.Mock };
        rejectInactiveMutatingAction: jest.Mock;
        spectatorGatewayEffectsService: {
          leaveCurrentRoom: jest.Mock;
        };
        joinRoomUseCase: { execute: jest.Mock };
        joinRoomGatewayEffectsService: { buildEffects: jest.Mock };
        roomUpdateGatewayEffectsService: { buildRoomView: jest.Mock };
        dispatchEvents: jest.Mock;
        triggerComAutoPlayIfNeeded: jest.Mock;
        playerRooms: Map<string, string>;
        server: object;
      };
      testGateway.activityTracker = { recordActivity: jest.fn() };
      testGateway.rejectInactiveMutatingAction = jest
        .fn()
        .mockResolvedValue(false);
      testGateway.spectatorGatewayEffectsService = {
        leaveCurrentRoom: jest.fn(() => calls.push('leave')),
      };
      testGateway.joinRoomUseCase = {
        execute: jest.fn(() => {
          calls.push('join');
          return Promise.resolve({
            success,
            data: success ? {} : undefined,
            normalizedUser: { userId: 'user-1' },
          });
        }),
      };
      testGateway.joinRoomGatewayEffectsService = {
        buildEffects: jest.fn().mockResolvedValue({ events: [], room }),
      };
      testGateway.roomUpdateGatewayEffectsService = {
        buildRoomView: jest.fn().mockResolvedValue({ room }),
      };
      testGateway.dispatchEvents = jest.fn();
      testGateway.triggerComAutoPlayIfNeeded = jest.fn();
      testGateway.playerRooms = new Map();
      testGateway.server = {};

      const result = await gateway.handleJoinRoom(
        {
          id: 'socket-1',
          data: { user: { id: 'user-1' } },
          emit: jest.fn(),
          join: jest.fn().mockResolvedValue(undefined),
        } as unknown as Socket,
        { roomId: 'room-1' },
      );
      return {
        result,
        calls,
        trigger: testGateway.triggerComAutoPlayIfNeeded,
      };
    };

    // A game waits while its owners are away, so coming back has to restart COM.
    it('wakes COM for a game in progress', async () => {
      const { result, trigger } = await join('playing');

      expect(result.success).toBe(true);
      expect(trigger).toHaveBeenCalledWith('room-1');
    });

    it('stops watching again after the seat is taken', async () => {
      const { calls } = await join('playing');

      expect(calls).toEqual(['leave', 'join', 'leave']);
    });

    it('leaves a waiting room alone', async () => {
      const { trigger } = await join('waiting');

      expect(trigger).not.toHaveBeenCalled();
    });
  });
});
