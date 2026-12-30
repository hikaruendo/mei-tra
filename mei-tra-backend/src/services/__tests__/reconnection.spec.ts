import { GameStateService } from '../game-state.service';
import { RoomService } from '../room.service';
import { IGameStateRepository } from '../../repositories/interfaces/game-state.repository.interface';
import { IRoomRepository } from '../../repositories/interfaces/room.repository.interface';
import { IUserProfileRepository } from '../../repositories/interfaces/user-profile.repository.interface';
import { GameStateFactory } from '../game-state.factory';
import { DomainPlayer, GameState } from '../../types/game.types';
import { Room, RoomStatus, RoomPlayer } from '../../types/room.types';
import { CardService } from '../card.service';
import { ChomboService } from '../chombo.service';
import { PlayService } from '../play.service';
import { IComPlayerService } from '../interfaces/com-player-service.interface';
import { RoomMembershipService } from '../room-membership.service';
import { IGameStateService } from '../interfaces/game-state-service.interface';
import { ReconnectionUseCase } from '../../use-cases/reconnection.use-case';
import { UserProfile } from '../../types/user.types';
import { asSeatId } from '../../types/identity.types';

const makeGamePlayer = (
  seatId: string,
  name: string,
  team: 0 | 1,
  overrides: Partial<DomainPlayer> = {},
): DomainPlayer => ({
  seatId: asSeatId(seatId),
  name,
  team,
  hand: [],
  isPasser: false,
  hasBroken: false,
  hasRequiredBroken: false,
  ...overrides,
});

const makeRoomPlayer = (
  seatId: string,
  name: string,
  team: 0 | 1,
  overrides: Partial<RoomPlayer> = {},
): RoomPlayer => ({
  socketId: '',
  seatId: asSeatId(seatId),
  name,
  team,
  hand: [],
  isPasser: false,
  hasBroken: false,
  hasRequiredBroken: false,
  isReady: true,
  isHost: false,
  joinedAt: new Date(),
  ...overrides,
});

describe('Reconnection Token Management', () => {
  describe('GameStateService', () => {
    let gameStateService: GameStateService;
    let gameStateRepository: jest.Mocked<IGameStateRepository>;
    let cardService: CardService;
    let playService: PlayService;
    let chomboService: ChomboService;

    beforeEach(() => {
      gameStateRepository = {
        findByRoomId: jest.fn(),
        create: jest.fn(),
        update: jest.fn().mockImplementation(
          async (_roomId: string, state: Partial<GameState>) =>
            ({
              ...state,
              version: ((state as GameState).version ?? 0) + 1,
            }) as GameState,
        ),
        persistRoomRoster: jest
          .fn()
          .mockImplementation(
            async (
              _roomId: string,
              _roomPlayers: RoomPlayer[],
              state: GameState,
            ) => ({
              ...state,
              version: (state.version ?? 0) + 1,
            }),
          ),
        delete: jest.fn(),
        updatePlayers: jest.fn(),
        updateGamePhase: jest.fn(),
        bulkUpdate: jest.fn(),
        deleteExpiredGameStates: jest.fn(),
      } as jest.Mocked<IGameStateRepository>;

      cardService = new CardService();
      playService = new PlayService(cardService);
      chomboService = new ChomboService(playService);
      gameStateService = new GameStateService(
        cardService,
        chomboService,
        gameStateRepository,
      );
    });

    describe('registerSeatToken', () => {
      it('should register a seat token in the token map', () => {
        const token = 'test-token-123';
        const seatId = asSeatId('player-1');

        gameStateService.registerSeatToken(token, seatId);

        // Verify by trying to find player by token
        const player = makeGamePlayer('player-1', 'Test Player', 0);

        // Add player to state first
        gameStateService.getState().players.push(player);

        const foundPlayer = gameStateService.findPlayerByReconnectToken(token);
        expect(foundPlayer).toBeTruthy();
        expect(foundPlayer?.seatId).toBe(seatId);
      });

      it('should overwrite existing token', () => {
        const token = 'test-token';
        const seatId1 = asSeatId('player-1');
        const seatId2 = asSeatId('player-2');

        gameStateService.registerSeatToken(token, seatId1);
        gameStateService.registerSeatToken(token, seatId2);

        const player1 = makeGamePlayer('player-1', 'Player 1', 0);

        const player2 = makeGamePlayer('player-2', 'Player 2', 1);

        gameStateService.getState().players.push(player1, player2);

        const foundPlayer = gameStateService.findPlayerByReconnectToken(token);
        expect(foundPlayer?.seatId).toBe(seatId2);
      });
    });

    describe('removeSeatToken', () => {
      it('should remove a seat token from the token map', () => {
        const token = 'test-token';
        const seatId = asSeatId('player-1');

        const player = makeGamePlayer('player-1', 'Test Player', 0);
        gameStateService.getState().players.push(player);

        gameStateService.registerSeatToken(token, seatId);

        // Token should find player
        expect(gameStateService.findPlayerByReconnectToken(token)?.seatId).toBe(
          seatId,
        );

        // Remove token
        gameStateService.removeSeatToken(seatId);

        // Should still find by fallback (seatId directly in players array)
        const foundPlayer = gameStateService.findPlayerByReconnectToken(seatId);
        expect(foundPlayer?.seatId).toBe(seatId);
      });

      it('should only remove token for specified player', () => {
        const token1 = 'token-1';
        const token2 = 'token-2';
        const seatId1 = asSeatId('player-1');
        const seatId2 = asSeatId('player-2');

        const player1 = makeGamePlayer('player-1', 'Player 1', 0);

        const player2 = makeGamePlayer('player-2', 'Player 2', 1);

        gameStateService.getState().players.push(player1, player2);

        gameStateService.registerSeatToken(token1, seatId1);
        gameStateService.registerSeatToken(token2, seatId2);

        // Remove token1
        gameStateService.removeSeatToken(seatId1);

        // Token1 should be removed, but can still find by seatId fallback
        expect(
          gameStateService.findPlayerByReconnectToken(seatId1)?.seatId,
        ).toBe(seatId1); // Fallback works

        // Token2 should still exist
        expect(
          gameStateService.findPlayerByReconnectToken(token2)?.seatId,
        ).toBe(seatId2);
      });
    });

    describe('loadState', () => {
      it('should rebuild seatIds map from persisted players', async () => {
        const roomId = 'room-123';
        const persistedState: GameState = {
          players: [
            {
              seatId: asSeatId('player-1'),
              name: 'Player 1',
              team: 0,
              hand: ['H2', 'D3'],
              isPasser: false,
              hasBroken: false,
              hasRequiredBroken: false,
            },
            {
              seatId: asSeatId('player-2'),
              name: 'Player 2',
              team: 1,
              hand: ['C4', 'S5'],
              isPasser: false,
              hasBroken: false,
              hasRequiredBroken: false,
            },
          ],
          currentSeatId: asSeatId('player-1'),
          gamePhase: 'play',
          deck: [],
          blowState: {
            currentTrump: null,
            currentHighestDeclaration: null,
            declarations: [],
            actionHistory: [],
            lastPasserSeatId: null,
            isRoundCancelled: false,
            currentBlowIndex: 0,
          },
          roundNumber: 1,
          pointsToWin: 10,
          teamScores: {
            0: { play: 0, total: 0 },
            1: { play: 0, total: 0 },
          },
          teamScoreRecords: {
            0: [],
            1: [],
          },
        };

        gameStateRepository.findByRoomId.mockResolvedValue(persistedState);

        await gameStateService.loadState(roomId);

        // Verify seatIds map was rebuilt
        const foundPlayer1 =
          gameStateService.findPlayerByReconnectToken('player-1');
        const foundPlayer2 =
          gameStateService.findPlayerByReconnectToken('player-2');

        expect(foundPlayer1?.seatId).toBe('player-1');
        expect(foundPlayer2?.seatId).toBe('player-2');
        expect(gameStateService.getState().currentSeatId).toBe('player-1');
        expect(gameStateRepository.update).not.toHaveBeenCalled();
      });

      it('should handle empty players array', async () => {
        const roomId = 'room-empty';
        const persistedState: GameState = {
          players: [],
          currentSeatId: null,
          gamePhase: null,
          deck: [],
          blowState: {
            currentTrump: null,
            currentHighestDeclaration: null,
            declarations: [],
            actionHistory: [],
            lastPasserSeatId: null,
            isRoundCancelled: false,
            currentBlowIndex: 0,
          },
          roundNumber: 1,
          pointsToWin: 10,
          teamScores: {
            0: { play: 0, total: 0 },
            1: { play: 0, total: 0 },
          },
          teamScoreRecords: {
            0: [],
            1: [],
          },
        };

        gameStateRepository.findByRoomId.mockResolvedValue(persistedState);

        await expect(gameStateService.loadState(roomId)).resolves.not.toThrow();
      });

      it('should surface persistence failures instead of caching empty state', async () => {
        const roomId = 'room-load-failure';
        gameStateRepository.findByRoomId.mockRejectedValue(
          new Error('database unavailable'),
        );

        await expect(gameStateService.loadState(roomId)).rejects.toThrow(
          'database unavailable',
        );
        expect(gameStateRepository.create).not.toHaveBeenCalled();
      });
    });

    describe('commitRosterTransition', () => {
      it('repairs and persists a stale waiting-room roster', async () => {
        const roomId = 'room-cold-start';
        const roomPlayers: RoomPlayer[] = [
          {
            socketId: 'stale-socket',
            seatId: asSeatId('seat-1'),
            userId: 'user-1',
            isAuthenticated: true,
            name: 'User 1',
            hand: [],
            team: 1,
            isPasser: false,
            isCOM: false,
            hasBroken: false,
            hasRequiredBroken: false,
            isReady: true,
            isHost: true,
            joinedAt: new Date('2026-07-19T00:00:00.000Z'),
          },
        ];

        gameStateService.setRoomId(roomId);
        gameStateService.getState().players = [];

        await gameStateService.commitRosterTransition({
          id: roomId,
          players: roomPlayers,
          hostSeatId: roomPlayers[0].seatId,
          settings: { maxPlayers: 4 },
        } as Room);

        expect(gameStateService.getState().players).toEqual([
          expect.objectContaining({
            seatId: asSeatId('seat-1'),
            name: 'User 1',
            team: 1,
          }),
        ]);
        expect(gameStateService.getState().players[0]?.team).toBe(1);
        expect(gameStateService.findPlayerByReconnectToken('user-1')).toEqual(
          expect.objectContaining({ seatId: asSeatId('seat-1') }),
        );
        expect(gameStateRepository.persistRoomRoster).toHaveBeenCalledWith(
          roomId,
          roomPlayers,
          expect.objectContaining({
            players: gameStateService.getState().players,
          }),
          'seat-1',
          undefined,
        );
      });
    });
  });

  describe('RoomService - Reconnection Features', () => {
    let roomService: RoomService;
    let roomRepository: jest.Mocked<IRoomRepository>;
    let userProfileRepository: jest.Mocked<IUserProfileRepository>;
    let gameStateFactory: GameStateFactory;
    let gameStateRepository: jest.Mocked<IGameStateRepository>;

    const baseRoom: Room = {
      id: 'room-123',
      name: 'Test Room',
      hostSeatId: asSeatId('player-1'),
      status: RoomStatus.PLAYING,
      settings: {
        maxPlayers: 4,
        isPrivate: false,
        password: null,
        pointsToWin: 10,
        allowSpectators: true,
      },
      players: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      lastActivityAt: new Date(),
    };

    beforeEach(() => {
      roomRepository = {
        prepareRematch: jest.fn(),
        getRoomLifecycleSnapshot: jest.fn(),
        findAll: jest.fn(),
        findById: jest.fn(),
        createWithHostSeat: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        findRoomsOlderThan: jest.fn(),
        findByStatus: jest.fn(),
        findByHostId: jest.fn(),
        findRecentCompletedMatchesByUserId: jest.fn(),
        findMatchPeriodsByRoomId: jest.fn(),
        findGameParticipants: jest.fn(),
        findHistoryMatchAccessByUser: jest.fn(),
        findHistoryViewerSeatId: jest.fn(),
        updateStatus: jest.fn(),
        updateLastActivity: jest.fn(),
        deleteExpiredRooms: jest.fn(),
      } as jest.Mocked<IRoomRepository>;

      userProfileRepository = {
        findById: jest.fn(),
        findByUsername: jest.fn(),
        findByUserIds: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        updateLastSeen: jest.fn(),
        updateGameStats: jest.fn(),
        searchByUsername: jest.fn(),
      } as jest.Mocked<IUserProfileRepository>;

      gameStateRepository = {
        findByRoomId: jest.fn(),
        create: jest.fn(),
        update: jest.fn().mockImplementation(
          async (_roomId: string, state: Partial<GameState>) =>
            ({
              ...state,
              version: ((state as GameState).version ?? 0) + 1,
            }) as GameState,
        ),
        persistRoomRoster: jest
          .fn()
          .mockImplementation(
            async (
              _roomId: string,
              _roomPlayers: RoomPlayer[],
              state: GameState,
            ) => ({
              ...state,
              version: (state.version ?? 0) + 1,
            }),
          ),
        delete: jest.fn(),
        updatePlayers: jest.fn(),
        updateGamePhase: jest.fn(),
        bulkUpdate: jest.fn(),
        deleteExpiredGameStates: jest.fn(),
      } as jest.Mocked<IGameStateRepository>;

      const cardService = new CardService();
      const playService = new PlayService(cardService);
      const chomboService = new ChomboService(playService);
      const comPlayerService: jest.Mocked<IComPlayerService> = {
        createComPlayer: jest.fn(),
        isComPlayer: jest.fn(),
      };
      gameStateFactory = new GameStateFactory(
        cardService,
        chomboService,
        gameStateRepository,
      );

      const roomMembershipService = {
        get: jest.fn().mockResolvedValue(null),
        reserve: jest.fn(),
        claim: jest
          .fn()
          .mockImplementation(
            (userId: string, roomId: string, seatId: string) =>
              Promise.resolve({
                result: 'reconnected',
                membership: {
                  userId,
                  roomId,
                  seatId: asSeatId(seatId),
                  status: 'active',
                  membershipVersion: 1,
                  transitionId: 'transition-1',
                  createdAt: new Date(),
                  updatedAt: new Date(),
                  lastSeenAt: new Date(),
                },
              }),
          ),
        cancelReservation: jest.fn().mockResolvedValue(false),
        release: jest.fn().mockResolvedValue('released'),
        releaseBySeat: jest.fn().mockResolvedValue(true),
        releaseRoom: jest.fn().mockResolvedValue(0),
      } as unknown as RoomMembershipService;

      roomService = new RoomService(
        roomRepository,
        userProfileRepository,
        gameStateFactory,
        comPlayerService,
        roomMembershipService,
      );
    });

    afterEach(() => {
      roomService.onModuleDestroy();
    });

    const cloneRoomPlayer = (player: RoomPlayer): RoomPlayer => ({
      ...player,
      hand: [...player.hand],
      joinedAt: new Date(player.joinedAt),
    });

    const cloneRoom = (room: Room): Room => ({
      ...room,
      players: room.players.map(cloneRoomPlayer),
      createdAt: new Date(room.createdAt),
      updatedAt: new Date(room.updatedAt),
      lastActivityAt: new Date(room.lastActivityAt),
    });

    const bindRoomRepositoryToState = (initialRoom: Room) => {
      let persistedRoom: Room | null = cloneRoom(initialRoom);

      roomRepository.findById.mockImplementation(async (roomId) => {
        if (!persistedRoom || persistedRoom.id !== roomId) {
          return null;
        }

        return cloneRoom(persistedRoom);
      });

      roomRepository.update.mockImplementation(async (roomId, updates) => {
        if (!persistedRoom || persistedRoom.id !== roomId) {
          return null;
        }

        persistedRoom = cloneRoom({
          ...persistedRoom,
          ...updates,
          players: persistedRoom.players,
        });
        return cloneRoom(persistedRoom);
      });

      roomRepository.updateLastActivity.mockImplementation(async (roomId) => {
        if (persistedRoom && persistedRoom.id === roomId) {
          persistedRoom.lastActivityAt = new Date();
        }
      });

      roomRepository.delete.mockImplementation(async (roomId) => {
        if (persistedRoom?.id === roomId) {
          persistedRoom = null;
        }
      });

      gameStateRepository.persistRoomRoster.mockImplementation(
        async (roomId, roomPlayers, state, hostId) => {
          if (persistedRoom?.id === roomId) {
            persistedRoom = cloneRoom({
              ...persistedRoom,
              hostSeatId: asSeatId(hostId ?? persistedRoom.hostSeatId),
              players: roomPlayers.map((player) => ({
                ...player,
                socketId: '',
              })),
            });
          }
          return {
            ...state,
            version: (state.version ?? 0) + 1,
          };
        },
      );

      return {
        getPersistedRoom: () =>
          persistedRoom ? cloneRoom(persistedRoom) : null,
      };
    };

    it('does not create game state for a deleted room', async () => {
      roomRepository.findById.mockResolvedValue(null);

      await expect(
        roomService.getRoomGameState('deleted-room'),
      ).rejects.toThrow('Room not found: deleted-room');
      expect(gameStateRepository.findByRoomId).not.toHaveBeenCalled();
      expect(gameStateRepository.create).not.toHaveBeenCalled();
    });

    it('does not overwrite current gameplay when updating roster metadata', async () => {
      const player = makeGamePlayer('player-1', 'Player 1', 0, {
        hand: ['stale-card'],
      });
      bindRoomRepositoryToState({
        ...baseRoom,
        players: [
          {
            ...player,
            socketId: 'socket-1',
            isReady: true,
            isHost: true,
            joinedAt: new Date(),
          },
        ],
      });
      const gameState = await roomService.getRoomGameState(baseRoom.id);
      gameState.getState().players = [
        {
          ...player,
          hand: ['current-card'],
        },
      ];

      await roomService.updatePlayerInRoom(baseRoom.id, player.seatId, {
        team: 1,
      });

      expect(gameState.getState().players[0]).toEqual(
        expect.objectContaining({
          team: 1,
          hand: ['current-card'],
        }),
      );
    });

    describe('convertPlayerToCOM', () => {
      it('does not convert a player who reconnected before timeout handling', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');
        const player: RoomPlayer = {
          socketId: 'socket-new',
          seatId: asSeatId(seatId),
          name: 'Test Player',
          team: 0,
          hand: ['H2'],
          isPasser: false,
          hasBroken: false,
          isReady: true,
          isHost: true,
          joinedAt: new Date(),
        };
        const room: Room = { ...baseRoom, players: [player] };
        roomRepository.findById.mockResolvedValue(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          makeGamePlayer(seatId, player.name, player.team, {
            hand: [...player.hand],
          }),
        ];
        gameState.applyPlayerConnectionState(seatId, {
          socketId: 'socket-new',
        });

        const result = await roomService.convertPlayerToCOM(roomId, seatId, {
          requireDisconnected: true,
        });

        expect(result).toBe(false);
        expect(room.players[0]).toEqual(player);
        expect(gameStateRepository.persistRoomRoster).not.toHaveBeenCalled();
      });

      it('should convert player to com and save to vacantSeats', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');

        const player: RoomPlayer = {
          socketId: 'socket-1',
          seatId: asSeatId('player-1'),
          name: 'Test Player',
          team: 0,
          hand: ['H2', 'D3', 'C4'],
          isPasser: false,
          hasBroken: false,
          isReady: true,
          isHost: true,
          joinedAt: new Date(),
        };

        const room: Room = {
          ...baseRoom,
          players: [player],
        };

        roomRepository.findById.mockResolvedValue(room);

        const result = await roomService.convertPlayerToCOM(roomId, seatId);

        expect(result).toBe(true);

        const persistedRoster =
          gameStateRepository.persistRoomRoster.mock.calls[0][1];
        expect(persistedRoster[0].seatId).toBe(seatId);
        expect(persistedRoster[0].isCOM).toBe(true);
        expect(persistedRoster[0].name).toBe('COM 1');
      });

      it('should keep reconnectToken when converting to com', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');

        const player: RoomPlayer = {
          socketId: 'socket-1',
          seatId: asSeatId('player-1'),
          name: 'Test Player',
          team: 0,
          hand: ['H2', 'D3'],
          isPasser: false,
          hasBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date(),
        };

        const room: Room = {
          ...baseRoom,
          players: [player],
        };

        roomRepository.findById.mockResolvedValue(room);

        // Register token first
        const gameState = await roomService.getRoomGameState(roomId);
        gameState.registerSeatToken(seatId, seatId);

        await roomService.convertPlayerToCOM(roomId, seatId);

        expect(gameState.findPlayerByReconnectToken(seatId)?.seatId).toBe(
          seatId,
        );
      });

      it('stops the replaced player from acting for or reconnecting to the COM seat while others play on', async () => {
        const roomId = 'room-idle';
        const seatId = asSeatId('player-1');
        bindRoomRepositoryToState({
          ...baseRoom,
          id: roomId,
          hostSeatId: seatId,
          players: [
            makeRoomPlayer(seatId, 'Idle Player', 0, {
              socketId: 'socket-1',
              userId: 'user-1',
              isAuthenticated: true,
              isHost: true,
            }),
            makeRoomPlayer('player-2', 'Still Playing', 1, {
              socketId: 'socket-2-live',
              userId: 'user-2',
              isAuthenticated: true,
            }),
          ],
        });
        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          makeGamePlayer(seatId, 'Idle Player', 0, { hand: ['H2'] }),
          makeGamePlayer(asSeatId('player-2'), 'Still Playing', 1, {
            hand: ['H3'],
          }),
        ];
        gameState.getState().gamePhase = 'play';
        gameState.registerSeatToken(seatId, seatId);
        gameState.registerSeatToken('user-1', seatId);
        gameState.applyPlayerConnectionState(seatId, {
          socketId: 'socket-1',
          userId: 'user-1',
          isAuthenticated: true,
        });

        await expect(
          roomService.convertPlayerToCOM(roomId, seatId),
        ).resolves.toBe(true);

        expect(gameState.findPlayerByActorId('user-1')).toBeNull();
        expect(gameState.getPlayerConnectionState(seatId)).toBeNull();
        // COM autoplay acts through the seat id.
        expect(gameState.findPlayerByActorId(seatId)?.isCOM).toBe(true);

        const reconnectMembershipService = {
          claim: jest.fn().mockResolvedValue({ result: 'claimed' }),
        } as unknown as RoomMembershipService;
        const reconnection = new ReconnectionUseCase(
          roomService,
          { upsertSessionUser: jest.fn() } as unknown as IGameStateService,
          reconnectMembershipService,
        );
        const result = await reconnection.execute({
          roomId,
          socketId: 'socket-2',
          authenticatedUser: {
            id: 'user-1',
            email: 'user@example.com',
            isAnonymous: false,
            profile: {} as UserProfile,
          },
        });

        expect(result).toEqual(
          expect.objectContaining({ success: false, code: 'sessionInvalid' }),
        );
        expect(reconnectMembershipService.claim).not.toHaveBeenCalled();
      });

      it('should keep current play references on the stable seat', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');

        const player: RoomPlayer = {
          socketId: 'socket-1',
          seatId: asSeatId(seatId),
          name: 'Test Player',
          team: 0,
          hand: ['JOKER', '9♣'],
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date(),
        };

        const room: Room = {
          ...baseRoom,
          players: [player],
        };

        roomRepository.findById.mockResolvedValue(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          {
            seatId: asSeatId(seatId),
            name: player.name,
            team: player.team,
            hand: [...player.hand],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
        ];
        gameState.getState().playState = {
          currentField: {
            cards: ['JOKER'],
            playedBySeatIds: [seatId],
            baseCard: 'JOKER',
            dealerSeatId: asSeatId(seatId),
            isComplete: false,
          },
          negriCard: null,
          neguri: { [seatId]: '9♣' },
          fields: [
            {
              cards: ['7♣', '8♣', '9♣', '10♣'],
              winnerSeatId: asSeatId(seatId),
              winnerTeam: 0,
              dealerSeatId: asSeatId(seatId),
            },
          ],
          lastWinnerSeatId: asSeatId(seatId),
          openDeclared: false,
          openDeclarerSeatId: asSeatId(seatId),
        };
        gameState.getState().pendingBrokenHandReveal = {
          seatId: asSeatId(seatId),
          handSnapshot: ['JOKER', '9♣'],
          startedAt: 100,
        };
        const result = await roomService.convertPlayerToCOM(roomId, seatId);

        expect(result).toBe(true);
        const comSeatId = gameState.getState().players[0].seatId;
        expect(comSeatId).toBe(seatId);
        expect(gameState.getState().playState?.currentField?.dealerSeatId).toBe(
          comSeatId,
        );
        expect(
          gameState.getState().playState?.currentField?.playedBySeatIds,
        ).toEqual([comSeatId]);
        expect(gameState.getState().playState?.fields[0]?.winnerSeatId).toBe(
          comSeatId,
        );
        expect(gameState.getState().playState?.fields[0]?.dealerSeatId).toBe(
          comSeatId,
        );
        expect(gameState.getState().playState?.lastWinnerSeatId).toBe(
          comSeatId,
        );
        expect(gameState.getState().playState?.openDeclarerSeatId).toBe(
          comSeatId,
        );
        expect(gameState.getState().pendingBrokenHandReveal?.seatId).toBe(
          comSeatId,
        );
        expect(gameState.getState().playState?.neguri[comSeatId]).toBe('9♣');
        expect(gameState.getState().players[0]?.team).toBe(0);
      });

      it('should keep current blow references on the stable seat', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');

        const player: RoomPlayer = {
          socketId: 'socket-1',
          seatId: asSeatId(seatId),
          name: 'Test Player',
          team: 0,
          hand: ['JOKER', '9♣'],
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date(),
        };

        const room: Room = {
          ...baseRoom,
          players: [player],
        };

        roomRepository.findById.mockResolvedValue(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          {
            seatId: asSeatId(seatId),
            name: player.name,
            team: player.team,
            hand: [...player.hand],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
        ];
        gameState.getState().blowState = {
          currentTrump: null,
          currentHighestDeclaration: {
            seatId: asSeatId(seatId),
            trumpType: 'tra',
            numberOfPairs: 6,
            timestamp: 1,
          },
          declarations: [
            {
              seatId: asSeatId(seatId),
              trumpType: 'tra',
              numberOfPairs: 6,
              timestamp: 1,
            },
          ],
          actionHistory: [
            {
              type: 'declare',
              seatId: asSeatId(seatId),
              trumpType: 'tra',
              numberOfPairs: 6,
              timestamp: 1,
            },
            {
              type: 'pass',
              seatId: asSeatId(seatId),
              timestamp: 2,
            },
          ],
          lastPasserSeatId: asSeatId(seatId),
          isRoundCancelled: false,
          currentBlowIndex: 0,
        };

        const result = await roomService.convertPlayerToCOM(roomId, seatId);

        expect(result).toBe(true);
        const comSeatId = gameState.getState().players[0].seatId;
        expect(comSeatId).toBe(seatId);
        expect(
          gameState.getState().blowState.currentHighestDeclaration?.seatId,
        ).toBe(comSeatId);
        expect(gameState.getState().blowState.declarations[0]?.seatId).toBe(
          comSeatId,
        );
        expect(
          gameState
            .getState()
            .blowState.actionHistory.map((action) => action.seatId),
        ).toEqual([comSeatId, comSeatId]);
        expect(gameState.getState().blowState.lastPasserSeatId).toBe(comSeatId);
      });

      it('should generate a unique COM id when another COM already has the same seat index id', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');
        const existingComId = 'com-timeout-1-old';

        const existingCom: RoomPlayer = {
          socketId: existingComId,
          seatId: asSeatId(existingComId),
          name: 'COM',
          team: 1,
          hand: ['7♣'],
          isCOM: true,
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date(),
        };

        const player: RoomPlayer = {
          socketId: 'socket-1',
          seatId: asSeatId(seatId),
          name: 'Test Player',
          team: 0,
          hand: ['JOKER', '9♣'],
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date(),
        };

        const room: Room = {
          ...baseRoom,
          players: [existingCom, player],
        };

        const roomState = bindRoomRepositoryToState(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          {
            seatId: asSeatId(existingCom.seatId),
            name: existingCom.name,
            team: existingCom.team,
            hand: [...existingCom.hand],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
            isCOM: true,
          },
          {
            seatId: asSeatId(seatId),
            name: player.name,
            team: player.team,
            hand: [...player.hand],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
        ];

        const result = await roomService.convertPlayerToCOM(roomId, seatId);

        expect(result).toBe(true);
        const convertedSeatId =
          roomState.getPersistedRoom()?.players[1]?.seatId ?? '';
        expect(convertedSeatId).toBe(seatId);
        expect(convertedSeatId).not.toBe(existingCom.seatId);
        expect(
          new Set(
            roomState
              .getPersistedRoom()
              ?.players.map((player) => player.seatId) ?? [],
          ).size,
        ).toBe(roomState.getPersistedRoom()?.players.length);
      });

      it('should return false if room not found', async () => {
        roomRepository.findById.mockResolvedValue(null);

        const result = await roomService.convertPlayerToCOM(
          'missing-room',
          asSeatId('player-1'),
        );

        expect(result).toBe(false);
      });

      it('should return false if player not found in room', async () => {
        const room: Room = {
          ...baseRoom,
          players: [],
        };

        roomRepository.findById.mockResolvedValue(room);

        const result = await roomService.convertPlayerToCOM(
          'room-123',
          asSeatId('missing-player'),
        );

        expect(result).toBe(false);
      });
    });

    describe('joinRoom with seatId matching', () => {
      it('replaces a waiting COM with an authenticated newcomer as a human', async () => {
        const roomId = 'room-newcomer';
        const host = {
          socketId: 'socket-host',
          seatId: asSeatId('seat-host'),
          userId: 'user-host',
          isAuthenticated: true,
          name: 'Host',
          team: 0 as const,
          hand: [],
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: true,
          joinedAt: new Date(),
        };
        const comSeat = {
          socketId: 'com-1',
          seatId: asSeatId('seat-com'),
          name: 'COM',
          team: 1 as const,
          hand: [],
          isPasser: true,
          isCOM: true,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: false,
          isHost: false,
          joinedAt: new Date(),
        };
        const roomState = bindRoomRepositoryToState({
          ...baseRoom,
          id: roomId,
          hostSeatId: host.seatId,
          status: RoomStatus.WAITING,
          players: [host, comSeat],
        });
        const restoredState = await roomService.getRoomGameState(roomId);
        restoredState.getState().gamePhase = 'waiting';

        const joined = await roomService.joinRoom(roomId, {
          socketId: 'socket-new',
          seatId: asSeatId('user-new'),
          userId: 'user-new',
          isAuthenticated: true,
          name: 'New Player',
        });

        expect(joined).toBe(true);
        expect(roomState.getPersistedRoom()?.players[1]).toEqual(
          expect.objectContaining({
            seatId: comSeat.seatId,
            userId: 'user-new',
            name: 'New Player',
            isCOM: false,
          }),
        );
      });

      it('seats a newcomer on the highest-numbered waiting COM', async () => {
        const roomId = 'room-numbered-coms';
        const seat = (name: string, team: 0 | 1, isCOM: boolean) => ({
          socketId: `socket-${name}`,
          seatId: asSeatId(`seat-${name}`),
          name,
          team,
          hand: [],
          isPasser: false,
          isCOM,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: !isCOM,
          isHost: !isCOM,
          joinedAt: new Date(),
        });
        const host = { ...seat('Host', 0, false), userId: 'user-host' };
        const roomState = bindRoomRepositoryToState({
          ...baseRoom,
          id: roomId,
          hostSeatId: host.seatId,
          status: RoomStatus.WAITING,
          players: [
            host,
            seat('COM 1', 1, true),
            seat('COM 2', 0, true),
            seat('COM 3', 1, true),
          ],
        });
        (await roomService.getRoomGameState(roomId)).getState().gamePhase =
          'waiting';

        await roomService.joinRoom(roomId, {
          socketId: 'socket-new',
          seatId: asSeatId('user-new'),
          userId: 'user-new',
          isAuthenticated: true,
          name: 'New Player',
        });

        expect(
          roomState.getPersistedRoom()?.players.map(({ name }) => name),
        ).toEqual(['Host', 'COM 1', 'COM 2', 'New Player']);
      });

      it('does not let a newcomer replace a timeout-owned COM seat', async () => {
        const roomId = 'room-reserved-timeout-seat';
        const host: RoomPlayer = {
          socketId: 'socket-host',
          seatId: asSeatId('seat-host'),
          userId: 'user-host',
          isAuthenticated: true,
          name: 'Host',
          team: 0,
          hand: [],
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: true,
          joinedAt: new Date(),
        };
        const timeoutSeat: RoomPlayer = {
          socketId: '',
          seatId: asSeatId('seat-timeout'),
          userId: 'user-disconnected',
          isAuthenticated: true,
          participantKey: 'user-disconnected',
          name: 'COM',
          team: 1,
          hand: [],
          isPasser: false,
          isCOM: true,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: false,
          isHost: false,
          joinedAt: new Date(),
        };
        const roomState = bindRoomRepositoryToState({
          ...baseRoom,
          id: roomId,
          hostSeatId: asSeatId(host.seatId),
          status: RoomStatus.WAITING,
          settings: { ...baseRoom.settings, maxPlayers: 2 },
          players: [host, timeoutSeat],
        });

        const joined = await roomService.joinRoom(roomId, {
          socketId: 'socket-new',
          seatId: asSeatId('user-new'),
          userId: 'user-new',
          isAuthenticated: true,
          name: 'New Player',
        });

        expect(joined).toBe(false);
        expect(roomState.getPersistedRoom()?.players[1]).toEqual(timeoutSeat);
      });

      it('adds a newcomer without overwriting a reserved COM game state', async () => {
        const roomId = 'room-reserved-seat-with-capacity';
        const host = makeRoomPlayer('seat-host', 'Host', 0, {
          userId: 'user-host',
          isAuthenticated: true,
          isHost: true,
        });
        const timeoutSeat = makeRoomPlayer('seat-timeout', 'COM', 1, {
          userId: 'user-disconnected',
          isAuthenticated: true,
          participantKey: 'user-disconnected',
          isCOM: true,
        });
        const roomState = bindRoomRepositoryToState({
          ...baseRoom,
          id: roomId,
          hostSeatId: asSeatId(host.seatId),
          status: RoomStatus.PLAYING,
          settings: { ...baseRoom.settings, maxPlayers: 3 },
          players: [host, timeoutSeat],
        });
        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().gamePhase = 'play';
        gameState.getState().players = [
          makeGamePlayer(host.seatId, host.name, host.team),
          makeGamePlayer(
            timeoutSeat.seatId,
            timeoutSeat.name,
            timeoutSeat.team,
            {
              isCOM: true,
            },
          ),
        ];

        const joined = await roomService.joinRoom(roomId, {
          socketId: 'socket-new',
          seatId: asSeatId('user-new'),
          userId: 'user-new',
          isAuthenticated: true,
          name: 'New Player',
        });

        expect(joined).toBe(true);
        expect(roomState.getPersistedRoom()?.players).toHaveLength(3);
        expect(
          gameState
            .getState()
            .players.find((player) => player.seatId === timeoutSeat.seatId),
        ).toEqual(expect.objectContaining({ isCOM: true }));
        expect(
          gameState
            .getState()
            .players.find((player) => player.name === 'New Player'),
        ).toEqual(expect.objectContaining({ isCOM: false }));
      });

      it('restores the owner of an in-memory vacant seat as a human', async () => {
        const roomId = 'room-vacant-owner';
        const seatId = asSeatId('seat-owner');
        const timeoutCOM: RoomPlayer = {
          socketId: 'com-timeout',
          seatId: asSeatId(seatId),
          name: 'COM',
          team: 0,
          hand: ['H2'],
          isPasser: false,
          isCOM: true,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: true,
          joinedAt: new Date(),
        };
        const roomState = bindRoomRepositoryToState({
          ...baseRoom,
          id: roomId,
          hostSeatId: asSeatId(seatId),
          status: RoomStatus.PLAYING,
          players: [timeoutCOM],
        });
        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().gamePhase = 'play';
        gameState.getState().players = [
          makeGamePlayer(seatId, 'COM', 0, {
            hand: ['H2'],
            isCOM: true,
          }),
        ];
        (
          roomService as unknown as {
            vacantSeats: Record<string, Record<string, unknown>>;
          }
        ).vacantSeats[roomId] = {
          [seatId]: {
            roomPlayer: {
              ...timeoutCOM,
              socketId: '',
              userId: 'user-owner',
              isAuthenticated: true,
              participantKey: 'user-owner',
              name: 'Owner',
              isCOM: false,
            },
          },
        };

        const joined = await roomService.joinRoom(roomId, {
          socketId: 'socket-owner',
          seatId: asSeatId('stale-player-id'),
          userId: 'user-owner',
          isAuthenticated: true,
          name: 'Owner',
        });

        expect(joined).toBe(true);
        expect(roomState.getPersistedRoom()?.players[0]).toEqual(
          expect.objectContaining({
            seatId: seatId,
            userId: 'user-owner',
            name: 'Owner',
            isCOM: false,
          }),
        );
        expect(gameState.getState().players[0]?.isCOM).toBe(false);
        expect(
          (
            roomService as unknown as {
              vacantSeats: Record<string, unknown>;
            }
          ).vacantSeats[roomId],
        ).toBeUndefined();
      });

      it('should restore same player to their previous seat', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');
        const user = {
          socketId: 'socket-new',
          seatId, // Same seatId
          name: 'Test Player',
        };

        // Setup: player left, vacantSeat exists with their seatId
        const comPlayer: RoomPlayer = {
          socketId: 'com-0',
          seatId: asSeatId(seatId),
          name: 'COM',
          team: 0,
          hand: [],
          isPasser: false,
          hasBroken: false,
          isReady: false,
          isHost: false,
          joinedAt: new Date(),
        };

        const room: Room = {
          ...baseRoom,
          id: roomId,
          players: [comPlayer],
        };

        const roomState = bindRoomRepositoryToState(room);
        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          makeGamePlayer(seatId, 'COM', 0, {
            hand: ['H2', 'D3', 'C4'],
            isCOM: true,
          }),
        ];

        // Manually set vacantSeat (simulating previous leave)

        (roomService as any)['vacantSeats'][roomId] = {
          [seatId]: {
            roomPlayer: {
              socketId: '',
              seatId,
              name: 'Test Player',
              team: 0,
              hand: ['H2', 'D3', 'C4'],
              isPasser: false,
              hasBroken: false,
              hasRequiredBroken: false,
              isReady: false,
              isHost: false,
              joinedAt: new Date(),
            },
          },
        };

        const result = await roomService.joinRoom(roomId, user);

        expect(result).toBe(true);

        // Verify player was restored to index 0
        const restoredRoom = roomState.getPersistedRoom();
        expect(restoredRoom?.players[0].seatId).toBe(comPlayer.seatId);
        expect(restoredRoom?.players[0].hand).toEqual([]);
        const restoredState = await roomService.getRoomGameState(roomId);
        expect(restoredState.getState().players[0].hand).toEqual([
          'H2',
          'D3',
          'C4',
        ]);
        expect(restoredRoom?.players[0].team).toBe(0);
      });

      it('should allow an existing player to rejoin a full waiting room', async () => {
        const roomId = 'room-123';
        const existingPlayer: RoomPlayer = {
          socketId: 'socket-old',
          seatId: asSeatId('player-1'),
          userId: 'user-1',
          isAuthenticated: true,
          name: 'Test Player',
          team: 0,
          hand: [],
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: true,
          joinedAt: new Date(),
        };
        const roomState = bindRoomRepositoryToState({
          ...baseRoom,
          id: roomId,
          status: RoomStatus.WAITING,
          settings: { ...baseRoom.settings, maxPlayers: 1 },
          players: [existingPlayer],
        });

        const result = await roomService.joinRoom(roomId, {
          socketId: 'socket-new',
          seatId: asSeatId('stale-player'),
          userId: 'user-1',
          isAuthenticated: true,
          name: 'Test Player',
        });

        expect(result).toBe(true);
        expect(roomState.getPersistedRoom()?.players[0].seatId).toBe(
          'player-1',
        );
        expect(roomState.getPersistedRoom()?.players[0].socketId).toBe('');
        expect(gameStateRepository.persistRoomRoster).toHaveBeenCalledWith(
          roomId,
          [expect.objectContaining({ seatId: asSeatId('player-1') })],
          expect.objectContaining({
            players: [
              expect.objectContaining({ seatId: asSeatId('player-1') }),
            ],
          }),
          'player-1',
          expect.objectContaining({
            type: 'claim',
            userId: 'user-1',
          }),
        );
      });

      it('should preserve host status when the room host replaces a COM placeholder', async () => {
        const roomId = 'room-123';
        const hostUser = {
          socketId: 'socket-host',
          seatId: asSeatId('player-1'),
          name: 'Host Player',
        };

        const comPlayer: RoomPlayer = {
          socketId: 'com-0',
          seatId: asSeatId('com-0'),
          name: 'COM',
          team: 0,
          hand: [],
          isPasser: false,
          isCOM: true,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: false,
          isHost: false,
          joinedAt: new Date(),
        };

        const room: Room = {
          ...baseRoom,
          hostSeatId: asSeatId(comPlayer.seatId),
          status: RoomStatus.WAITING,
          players: [comPlayer],
        };

        roomRepository.findById.mockResolvedValue(room);

        const result = await roomService.joinRoom(roomId, hostUser);

        expect(result).toBe(true);
        expect(gameStateRepository.persistRoomRoster).toHaveBeenCalledWith(
          roomId,
          [
            expect.objectContaining({
              seatId: asSeatId('com-0'),
              isHost: true,
            }),
          ],
          expect.any(Object),
          'com-0',
          undefined,
        );
      });

      it('should normalize duplicate host flags based on room.hostSeatId', async () => {
        const roomId = 'room-123';
        const room: Room = {
          ...baseRoom,
          hostSeatId: asSeatId('player-2'),
          players: [
            {
              socketId: 'socket-1',
              seatId: asSeatId('player-1'),
              name: 'Player1',
              team: 0,
              hand: [],
              isPasser: false,
              hasBroken: false,
              hasRequiredBroken: false,
              isReady: false,
              isHost: true,
              joinedAt: new Date(),
            },
            {
              socketId: 'socket-2',
              seatId: asSeatId('player-2'),
              name: 'Player2',
              team: 1,
              hand: [],
              isPasser: false,
              hasBroken: false,
              hasRequiredBroken: false,
              isReady: false,
              isHost: true,
              joinedAt: new Date(),
            },
          ] as RoomPlayer[],
        };

        roomRepository.findById.mockResolvedValue(room);

        const normalizedRoom = await roomService.getRoom(roomId);

        expect(
          normalizedRoom?.players.find((player) => player.seatId === 'player-1')
            ?.isHost,
        ).toBe(false);
        expect(
          normalizedRoom?.players.find((player) => player.seatId === 'player-2')
            ?.isHost,
        ).toBe(true);
      });

      it('should restore the correct com seat even when repository order changes', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');
        const user = {
          socketId: 'socket-new',
          seatId,
          name: 'Test Player',
        };

        const otherCom: RoomPlayer = {
          socketId: 'com-other',
          seatId: asSeatId('com-other'),
          name: 'COM',
          team: 1,
          hand: [],
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: false,
          isHost: false,
          joinedAt: new Date('2026-03-13T10:00:00.000Z'),
        };

        const targetCom: RoomPlayer = {
          socketId: 'com-target',
          seatId: asSeatId(seatId),
          name: 'COM',
          team: 0,
          hand: [],
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: false,
          isHost: false,
          joinedAt: new Date('2026-03-13T10:01:00.000Z'),
        };

        const room: Room = {
          ...baseRoom,
          players: [otherCom, targetCom],
        };

        const roomState = bindRoomRepositoryToState(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          {
            seatId: asSeatId(otherCom.seatId),
            name: otherCom.name,
            team: otherCom.team,
            hand: [],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
            isCOM: true,
          },
          {
            seatId: asSeatId(targetCom.seatId),
            name: targetCom.name,
            team: targetCom.team,
            hand: ['H2', 'D3', 'C4'],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
            isCOM: true,
          },
        ];

        // The current repository order places the vacant seat at index 1.

        (roomService as any)['vacantSeats'][roomId] = {
          [seatId]: {
            roomPlayer: {
              socketId: '',
              seatId,
              name: 'Test Player',
              team: 0,
              hand: ['H2', 'D3', 'C4'],
              isPasser: false,
              hasBroken: false,
              hasRequiredBroken: false,
              isReady: false,
              isHost: false,
              joinedAt: new Date(),
            },
          },
        };

        const result = await roomService.joinRoom(roomId, user);

        expect(result).toBe(true);
        const updatedRoom = roomState.getPersistedRoom();
        expect(updatedRoom?.players[0].seatId).toBe(otherCom.seatId);
        expect(updatedRoom?.players[1].seatId).toBe(targetCom.seatId);
        expect(updatedRoom?.players[1].hand).toEqual([]);
        expect(gameState.getState().players[0].seatId).toBe(otherCom.seatId);
        expect(gameState.getState().players[1].seatId).toBe(targetCom.seatId);
        expect(gameState.getState().players[1].hand).toEqual([
          'H2',
          'D3',
          'C4',
        ]);
      });

      it('should restore the latest com hand after cards were played while disconnected', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');
        const user = {
          socketId: 'socket-new',
          seatId,
          name: 'Test Player',
        };

        const targetCom: RoomPlayer = {
          socketId: 'com-target',
          seatId: asSeatId(seatId),
          name: 'COM',
          team: 0,
          hand: ['H2', 'D3'],
          isCOM: true,
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date('2026-03-13T10:01:00.000Z'),
        };

        const room: Room = {
          ...baseRoom,
          players: [targetCom],
        };

        const roomState = bindRoomRepositoryToState(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          {
            seatId: asSeatId(targetCom.seatId),
            name: targetCom.name,
            team: targetCom.team,
            hand: ['H2', 'D3'],
            isPasser: true,
            hasBroken: false,
            hasRequiredBroken: false,
            isCOM: true,
          },
        ];

        // Snapshot at leave time still had three cards, but the com has since
        // played one and only holds two.

        (roomService as any)['vacantSeats'][roomId] = {
          [seatId]: {
            roomPlayer: {
              socketId: '',
              seatId,
              name: 'Test Player',
              team: 0,
              hand: ['H2', 'D3', 'C4'],
              isPasser: false,
              hasBroken: false,
              hasRequiredBroken: false,
              isReady: true,
              isHost: false,
              joinedAt: new Date(),
            },
          },
        };

        const result = await roomService.joinRoom(roomId, user);

        expect(result).toBe(true);
        const updatedRoom = roomState.getPersistedRoom();
        expect(updatedRoom?.players[0].seatId).toBe(targetCom.seatId);
        expect(updatedRoom?.players[0].hand).toEqual([]);
        expect(gameState.getState().players[0].seatId).toBe(targetCom.seatId);
        expect(gameState.getState().players[0].hand).toEqual(['H2', 'D3']);
        expect(gameState.getState().players[0].isPasser).toBe(true);
      });

      it('should keep field references on the stable seat when a player rejoins', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');
        const user = {
          socketId: 'socket-new',
          seatId,
          name: 'Test Player',
        };

        const targetCom: RoomPlayer = {
          socketId: 'com-target',
          seatId: asSeatId(seatId),
          name: 'COM',
          team: 0,
          hand: ['H2', 'D3'],
          isCOM: true,
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date('2026-03-13T10:01:00.000Z'),
        };

        const room: Room = {
          ...baseRoom,
          players: [targetCom],
        };

        roomRepository.findById.mockResolvedValue(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          {
            seatId: asSeatId(targetCom.seatId),
            name: targetCom.name,
            team: targetCom.team,
            hand: ['H2', 'D3'],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
            isCOM: true,
          },
        ];
        gameState.getState().playState = {
          currentField: {
            cards: ['9♥'],
            playedBySeatIds: [targetCom.seatId],
            baseCard: '9♥',
            dealerSeatId: asSeatId(targetCom.seatId),
            isComplete: false,
          },
          negriCard: null,
          neguri: { [targetCom.seatId]: '5♦' },
          fields: [
            {
              cards: ['7♣', '8♣', '9♣', '10♣'],
              winnerSeatId: asSeatId(targetCom.seatId),
              winnerTeam: 0,
              dealerSeatId: asSeatId(targetCom.seatId),
            },
          ],
          lastWinnerSeatId: asSeatId(targetCom.seatId),
          openDeclared: false,
          openDeclarerSeatId: asSeatId(targetCom.seatId),
        };
        gameState.getState().pendingBrokenHandReveal = {
          seatId: asSeatId(targetCom.seatId),
          handSnapshot: ['H2', 'D3'],
          startedAt: 100,
        };
        (roomService as any)['vacantSeats'][roomId] = {
          [seatId]: {
            roomPlayer: {
              socketId: '',
              seatId,
              name: 'Test Player',
              team: 0,
              hand: ['H2', 'D3'],
              isPasser: false,
              hasBroken: false,
              hasRequiredBroken: false,
              isReady: true,
              isHost: false,
              joinedAt: new Date(),
            },
          },
        };

        const result = await roomService.joinRoom(roomId, user);

        expect(result).toBe(true);
        expect(gameState.getState().playState?.currentField?.dealerSeatId).toBe(
          targetCom.seatId,
        );
        expect(
          gameState.getState().playState?.currentField?.playedBySeatIds,
        ).toEqual([targetCom.seatId]);
        expect(gameState.getState().playState?.fields[0]?.winnerSeatId).toBe(
          targetCom.seatId,
        );
        expect(gameState.getState().playState?.fields[0]?.dealerSeatId).toBe(
          targetCom.seatId,
        );
        expect(gameState.getState().playState?.lastWinnerSeatId).toBe(
          targetCom.seatId,
        );
        expect(gameState.getState().playState?.openDeclarerSeatId).toBe(
          targetCom.seatId,
        );
        expect(gameState.getState().pendingBrokenHandReveal?.seatId).toBe(
          targetCom.seatId,
        );
        expect(gameState.getState().playState?.neguri[targetCom.seatId]).toBe(
          '5♦',
        );
        expect(
          gameState
            .getState()
            .players.find((player) => player.seatId === targetCom.seatId)?.team,
        ).toBe(0);
      });

      it('should keep blow references on the stable seat when a player rejoins', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');
        const user = {
          socketId: 'socket-new',
          seatId,
          name: 'Test Player',
        };

        const targetCom: RoomPlayer = {
          socketId: 'com-target',
          seatId: asSeatId(seatId),
          name: 'COM',
          team: 0,
          hand: ['H2', 'D3'],
          isCOM: true,
          isPasser: true,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date('2026-03-13T10:01:00.000Z'),
        };

        const room: Room = {
          ...baseRoom,
          players: [targetCom],
        };

        roomRepository.findById.mockResolvedValue(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          {
            seatId: asSeatId(targetCom.seatId),
            name: targetCom.name,
            team: targetCom.team,
            hand: ['H2', 'D3'],
            isPasser: true,
            hasBroken: false,
            hasRequiredBroken: false,
            isCOM: true,
          },
        ];
        gameState.getState().blowState = {
          currentTrump: null,
          currentHighestDeclaration: {
            seatId: asSeatId(targetCom.seatId),
            trumpType: 'club',
            numberOfPairs: 6,
            timestamp: 1,
          },
          declarations: [
            {
              seatId: asSeatId(targetCom.seatId),
              trumpType: 'club',
              numberOfPairs: 6,
              timestamp: 1,
            },
          ],
          actionHistory: [
            {
              type: 'declare',
              seatId: asSeatId(targetCom.seatId),
              trumpType: 'club',
              numberOfPairs: 6,
              timestamp: 1,
            },
            {
              type: 'pass',
              seatId: asSeatId(targetCom.seatId),
              timestamp: 2,
            },
          ],
          lastPasserSeatId: asSeatId(targetCom.seatId),
          isRoundCancelled: false,
          currentBlowIndex: 0,
        };

        (roomService as any)['vacantSeats'][roomId] = {
          [seatId]: {
            roomPlayer: {
              socketId: '',
              seatId,
              name: 'Test Player',
              team: 0,
              hand: ['H2', 'D3'],
              isPasser: true,
              hasBroken: false,
              hasRequiredBroken: false,
              isReady: true,
              isHost: false,
              joinedAt: new Date(),
            },
          },
        };

        const result = await roomService.joinRoom(roomId, user);

        expect(result).toBe(true);
        expect(
          gameState.getState().blowState.currentHighestDeclaration?.seatId,
        ).toBe(targetCom.seatId);
        expect(gameState.getState().blowState.declarations[0]?.seatId).toBe(
          targetCom.seatId,
        );
        expect(
          gameState
            .getState()
            .blowState.actionHistory.map((action) => action.seatId),
        ).toEqual([targetCom.seatId, targetCom.seatId]);
        expect(gameState.getState().blowState.lastPasserSeatId).toBe(
          targetCom.seatId,
        );
      });

      it('should advance blow turn when a joining player replaces a COM that already acted', async () => {
        const roomId = 'room-123';
        const replacingComId = 'com-2';
        const joiningSeatId = 'player-2';
        const nextSeatId = 'player-3';
        const user = {
          socketId: 'socket-new',
          seatId: asSeatId(joiningSeatId),
          name: 'Player 2',
        };
        const comPlayer: RoomPlayer = {
          socketId: 'com-socket',
          seatId: asSeatId(replacingComId),
          name: 'COM 2',
          team: 0,
          hand: ['H2', 'D3'],
          isCOM: true,
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date('2026-03-13T10:01:00.000Z'),
        };
        const nextRoomPlayer: RoomPlayer = {
          socketId: 'socket-3',
          seatId: asSeatId(nextSeatId),
          name: 'Player 3',
          team: 1,
          hand: ['C4', 'S5'],
          isCOM: false,
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date('2026-03-13T10:02:00.000Z'),
        };
        const room: Room = {
          ...baseRoom,
          players: [comPlayer, nextRoomPlayer],
        };

        roomRepository.findById.mockResolvedValue(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameStateRepository.update.mockImplementation(
          async (_roomId, state) => ({
            ...gameState.getState(),
            ...state,
            version: (gameState.getState().version ?? 0) + 1,
          }),
        );
        gameState.getState().gamePhase = 'blow';
        gameState.getState().players = [
          {
            seatId: asSeatId(replacingComId),
            name: 'COM 2',
            team: 0,
            hand: ['H2', 'D3'],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
            isCOM: true,
          },
          {
            seatId: asSeatId(nextSeatId),
            name: 'Player 3',
            team: 1,
            hand: ['C4', 'S5'],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
        ];
        gameState.getState().currentSeatId = asSeatId(replacingComId);
        gameState.getState().blowState = {
          currentTrump: null,
          currentHighestDeclaration: {
            seatId: asSeatId(replacingComId),
            trumpType: 'daiya',
            numberOfPairs: 7,
            timestamp: 1,
          },
          declarations: [
            {
              seatId: asSeatId(replacingComId),
              trumpType: 'daiya',
              numberOfPairs: 7,
              timestamp: 1,
            },
          ],
          actionHistory: [
            {
              type: 'declare',
              seatId: asSeatId(replacingComId),
              trumpType: 'daiya',
              numberOfPairs: 7,
              timestamp: 1,
            },
          ],
          lastPasserSeatId: null,
          isRoundCancelled: false,
          currentBlowIndex: 0,
        };

        const result = await roomService.joinRoom(roomId, user);

        expect(result).toBe(true);
        expect(gameState.getState().players[0]?.seatId).toBe(replacingComId);
        expect(
          gameState.getState().blowState.currentHighestDeclaration?.seatId,
        ).toBe(replacingComId);
        expect(gameState.getState().blowState.declarations[0]?.seatId).toBe(
          replacingComId,
        );
        expect(gameState.getState().currentSeatId).toBe(nextSeatId);
        expect(gameState.getCurrentPlayerIndex()).toBe(1);
        expect(gameStateRepository.persistRoomRoster).toHaveBeenCalledWith(
          roomId,
          expect.any(Array),
          expect.objectContaining({ currentSeatId: nextSeatId }),
          expect.any(String),
          undefined,
        );
      });

      it('should inherit the original seat blow action when a different player takes a vacant blow seat', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('seat-left');
        const joiningSeatId = 'player-join';
        const nextSeatId = 'player-next';
        const user = {
          socketId: 'socket-join',
          seatId: asSeatId(joiningSeatId),
          name: 'Joining Player',
        };
        const comPlayer: RoomPlayer = {
          socketId: 'com-socket',
          seatId: asSeatId(seatId),
          name: 'COM',
          team: 0,
          hand: ['H2', 'D3'],
          isCOM: true,
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date('2026-03-13T10:01:00.000Z'),
        };
        const nextRoomPlayer: RoomPlayer = {
          socketId: 'socket-next',
          seatId: asSeatId(nextSeatId),
          name: 'Next Player',
          team: 1,
          hand: ['C4', 'S5'],
          isCOM: false,
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date('2026-03-13T10:02:00.000Z'),
        };
        const room: Room = {
          ...baseRoom,
          players: [comPlayer, nextRoomPlayer],
        };

        roomRepository.findById.mockResolvedValue(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameStateRepository.update.mockImplementation(
          async (_roomId, state) => ({
            ...gameState.getState(),
            ...state,
            version: (gameState.getState().version ?? 0) + 1,
          }),
        );
        gameState.getState().gamePhase = 'blow';
        gameState.getState().players = [
          {
            seatId: asSeatId(seatId),
            name: 'COM',
            team: 0,
            hand: ['H2', 'D3'],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
            isCOM: true,
          },
          {
            seatId: asSeatId(nextSeatId),
            name: 'Next Player',
            team: 1,
            hand: ['C4', 'S5'],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
        ];
        gameState.getState().currentSeatId = asSeatId(seatId);
        gameState.getState().blowState = {
          currentTrump: null,
          currentHighestDeclaration: {
            seatId: asSeatId(seatId),
            trumpType: 'club',
            numberOfPairs: 7,
            timestamp: 1,
          },
          declarations: [
            {
              seatId: asSeatId(seatId),
              trumpType: 'club',
              numberOfPairs: 7,
              timestamp: 1,
            },
          ],
          actionHistory: [
            {
              type: 'declare',
              seatId: asSeatId(seatId),
              trumpType: 'club',
              numberOfPairs: 7,
              timestamp: 1,
            },
          ],
          lastPasserSeatId: null,
          isRoundCancelled: false,
          currentBlowIndex: 0,
        };
        (roomService as any)['vacantSeats'][roomId] = {
          [seatId]: {
            roomPlayer: {
              socketId: 'socket-left',
              seatId: seatId,
              name: 'Left Player',
              team: 0,
              hand: ['H2', 'D3'],
              isPasser: false,
              hasBroken: false,
              hasRequiredBroken: false,
              isReady: true,
              isHost: false,
              joinedAt: new Date('2026-03-13T09:59:00.000Z'),
            },
          },
        };

        const result = await roomService.joinRoom(roomId, user);

        expect(result).toBe(true);
        expect(gameState.getState().players[0]?.seatId).toBe(seatId);
        expect(
          gameState.getState().blowState.currentHighestDeclaration?.seatId,
        ).toBe(seatId);
        expect(gameState.getState().blowState.declarations[0]?.seatId).toBe(
          seatId,
        );
        expect(gameState.getState().blowState.actionHistory[0]?.seatId).toBe(
          seatId,
        );
        expect(gameState.getState().currentSeatId).toBe(nextSeatId);
        expect(gameState.getCurrentPlayerIndex()).toBe(1);
        expect(gameStateRepository.persistRoomRoster).toHaveBeenCalledWith(
          roomId,
          expect.any(Array),
          expect.objectContaining({ currentSeatId: nextSeatId }),
          expect.any(String),
          undefined,
        );
        expect(gameStateRepository.update).not.toHaveBeenCalled();
      });

      it('should let a different player claim a vacant seat without changing its id', async () => {
        const roomId = 'room-123';
        const originalSeatId = asSeatId('player-1');
        const newUser = {
          socketId: 'socket-2',
          seatId: asSeatId('player-2'),
          name: 'New Player',
        };

        const comPlayer: RoomPlayer = {
          socketId: 'com-0',
          seatId: asSeatId(originalSeatId),
          name: 'COM',
          team: 0,
          hand: [],
          isPasser: false,
          hasBroken: false,
          isReady: false,
          isHost: false,
          joinedAt: new Date(),
        };

        const room: Room = {
          ...baseRoom,
          id: roomId,
          players: [comPlayer],
        };

        const roomState = bindRoomRepositoryToState(room);

        // Setup game state and register original token
        const gameState = await roomService.getRoomGameState(roomId);
        gameState.registerSeatToken(originalSeatId, originalSeatId);

        (roomService as any)['vacantSeats'][roomId] = {
          [originalSeatId]: {
            roomPlayer: {
              socketId: '',
              seatId: originalSeatId,
              name: 'Test Player',
              team: 1,
              hand: ['H2', 'D3'],
              isPasser: false,
              hasBroken: false,
              hasRequiredBroken: false,
              isReady: false,
              isHost: false,
              joinedAt: new Date(),
            },
          },
        };

        const result = await roomService.joinRoom(roomId, newUser);

        expect(result).toBe(true);

        // New player should get the seat
        const updatedRoom = roomState.getPersistedRoom();
        expect(updatedRoom?.players[0].seatId).toBe(comPlayer.seatId);
        expect(updatedRoom?.players[0].participantKey).toBe('player-2');
        expect(updatedRoom?.players[0].hand).toEqual([]);
        expect(gameState.getState().players[0].hand).toEqual([]);

        expect(gameState.getState().players[0]).toEqual(
          expect.objectContaining({
            seatId: originalSeatId,
            name: 'New Player',
            isCOM: false,
          }),
        );
      });
    });

    it('restores a timeout-owned COM seat and clears the in-memory snapshot', async () => {
      const roomId = 'room-timeout-reconnect';
      const seatId = asSeatId('seat-timeout');
      const roomState = bindRoomRepositoryToState({
        ...baseRoom,
        id: roomId,
        hostSeatId: asSeatId(seatId),
        status: RoomStatus.PLAYING,
        players: [
          {
            socketId: '',
            seatId: asSeatId(seatId),
            userId: 'user-1',
            isAuthenticated: true,
            participantKey: 'user-1',
            name: 'COM',
            team: 0,
            hand: ['A♠'],
            isPasser: false,
            isCOM: true,
            hasBroken: false,
            hasRequiredBroken: false,
            isReady: true,
            isHost: true,
            joinedAt: new Date(),
          },
        ],
      });
      const gameState = await roomService.getRoomGameState(roomId);
      gameState.getState().players = [
        makeGamePlayer(seatId, 'COM', 0, {
          hand: ['A♠'],
          isCOM: true,
        }),
      ];
      (
        roomService as unknown as { vacantSeats: Record<string, unknown> }
      ).vacantSeats[roomId] = {
        [seatId]: {
          roomPlayer: {
            ...roomState.getPersistedRoom()!.players[0],
            name: 'Original Player',
          },
        },
      };

      const result = await roomService.handlePlayerReconnection(
        roomId,
        seatId,
        'socket-new',
        'user-1',
        'Original Player',
      );

      expect(result).toEqual({ success: true });
      expect(roomState.getPersistedRoom()?.players[0]).toEqual(
        expect.objectContaining({
          seatId: asSeatId(seatId),
          userId: 'user-1',
          name: 'Original Player',
          isCOM: false,
        }),
      );
      expect(gameState.getState().players[0]).toEqual(
        expect.objectContaining({ name: 'Original Player', isCOM: false }),
      );
      expect(
        (roomService as unknown as { vacantSeats: Record<string, unknown> })
          .vacantSeats[roomId],
      ).toBeUndefined();
    });

    // Round results only advance on the host's confirmation, so the host must
    // stay on a seat a person can press the button from.
    describe('host handoff', () => {
      const roomId = 'room-host-handoff';

      const seatedTable = (hostSeatId: string, players: RoomPlayer[]) =>
        bindRoomRepositoryToState({
          ...baseRoom,
          id: roomId,
          hostSeatId: asSeatId(hostSeatId),
          status: RoomStatus.PLAYING,
          players,
        });

      const seatGamePlayers = async (players: RoomPlayer[]) => {
        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().gamePhase = 'round-end';
        gameState.getState().players = players.map((player) =>
          makeGamePlayer(player.seatId, player.name, player.team, {
            isCOM: player.isCOM,
          }),
        );
        return gameState;
      };

      const connect = (
        gameState: Awaited<ReturnType<RoomService['getRoomGameState']>>,
        seatId: string,
      ) =>
        gameState.applyPlayerConnectionState(asSeatId(seatId), {
          socketId: `socket-${seatId}`,
          userId: `user-${seatId}`,
          isAuthenticated: true,
        });

      it('hands the host to a connected human when the host leaves mid-game', async () => {
        const players = [
          makeRoomPlayer('host', 'Host', 0, { userId: 'user-host' }),
          makeRoomPlayer('offline', 'Offline', 1, { userId: 'user-offline' }),
          makeRoomPlayer('online', 'Online', 0, { userId: 'user-online' }),
          makeRoomPlayer('com', 'COM', 1, { isCOM: true }),
        ];
        const table = seatedTable('host', players);
        const gameState = await seatGamePlayers(players);
        connect(gameState, 'host');
        connect(gameState, 'online');

        await roomService.leaveRoom(roomId, asSeatId('host'));

        // 'offline' is first among the humans but could never press the button.
        expect(table.getPersistedRoom()?.hostSeatId).toBe('online');
      });

      it('hands the host on when the host seat times out to COM', async () => {
        const players = [
          makeRoomPlayer('host', 'Host', 0, { userId: 'user-host' }),
          makeRoomPlayer('online', 'Online', 1, { userId: 'user-online' }),
        ];
        const table = seatedTable('host', players);
        const gameState = await seatGamePlayers(players);
        connect(gameState, 'online');

        await roomService.convertPlayerToCOM(roomId, asSeatId('host'));

        expect(table.getPersistedRoom()?.hostSeatId).toBe('online');
      });

      it('leaves the host on the COM seat when no human is left', async () => {
        const players = [
          makeRoomPlayer('host', 'Host', 0, { userId: 'user-host' }),
          makeRoomPlayer('com', 'COM', 1, { isCOM: true }),
        ];
        const table = seatedTable('host', players);
        await seatGamePlayers(players);

        await roomService.convertPlayerToCOM(roomId, asSeatId('host'));

        expect(table.getPersistedRoom()?.hostSeatId).toBe('host');
        expect(table.getPersistedRoom()?.players[0].isCOM).toBe(true);
      });

      it('keeps a game for the last person who leaves it, even across a restart', async () => {
        const players = [
          makeRoomPlayer('mine', 'Mine', 0, {
            userId: 'user-mine',
            isAuthenticated: true,
            participantKey: 'user-mine',
          }),
          makeRoomPlayer('com', 'COM', 1, { isCOM: true }),
        ];
        const table = seatedTable('mine', players);
        const gameState = await seatGamePlayers(players);
        gameState.getState().gamePhase = 'play';
        connect(gameState, 'mine');

        await roomService.leaveRoom(roomId, asSeatId('mine'));

        expect(roomRepository.delete).not.toHaveBeenCalled();
        const kept = table.getPersistedRoom()?.players[0];
        expect(kept).toMatchObject({ isCOM: true, userId: 'user-mine' });

        // The lobby still lists it, which is how they find their way back.
        roomRepository.findAll.mockResolvedValue([table.getPersistedRoom()!]);
        expect((await roomService.listRooms()).map((room) => room.id)).toEqual([
          roomId,
        ]);

        // A restart forgets the in-memory vacant seat; the seat owner remains.
        (
          roomService as unknown as { vacantSeats: Record<string, unknown> }
        ).vacantSeats = {};

        const joined = await roomService.joinRoom(roomId, {
          socketId: 'socket-mine-again',
          seatId: asSeatId('stale-seat'),
          userId: 'user-mine',
          isAuthenticated: true,
          name: 'Mine',
        });

        expect(joined).toBe(true);
        expect(table.getPersistedRoom()?.players[0]).toMatchObject({
          seatId: 'mine',
          isCOM: false,
        });
        expect(table.getPersistedRoom()?.hostSeatId).toBe('mine');
      });

      it('lets other leavers go while someone is still playing', async () => {
        const players = [
          makeRoomPlayer('leaver', 'Leaver', 0, { userId: 'user-leaver' }),
          makeRoomPlayer('stays', 'Stays', 1, { userId: 'user-stays' }),
        ];
        const table = seatedTable('stays', players);
        const gameState = await seatGamePlayers(players);
        connect(gameState, 'stays');

        await roomService.leaveRoom(roomId, asSeatId('leaver'));

        // Someone else can take the seat, as before.
        expect(table.getPersistedRoom()?.players[0]).toMatchObject({
          isCOM: true,
        });
        expect(table.getPersistedRoom()?.players[0].userId).toBeFalsy();
      });

      it('keeps a finished game without holding the seat when the last person leaves', async () => {
        const players = [
          makeRoomPlayer('mine', 'Mine', 0, { userId: 'user-mine' }),
          makeRoomPlayer('com', 'COM', 1, { isCOM: true }),
        ];
        const table = seatedTable('mine', players);
        const finished = table.getPersistedRoom()!;
        finished.status = RoomStatus.FINISHED;
        const finishedTable = bindRoomRepositoryToState(finished);
        const gameState = await seatGamePlayers(players);
        gameState.getState().gameOver = {
          winner: 'Team 0',
          winningTeam: 0,
          finalScores: gameState.getState().teamScores,
        };

        await roomService.leaveRoom(roomId, asSeatId('mine'));

        expect(roomRepository.delete).not.toHaveBeenCalled();
        expect(finishedTable.getPersistedRoom()?.players[0]).toMatchObject({
          isCOM: true,
        });
        expect(finishedTable.getPersistedRoom()?.players[0].userId).toBeFalsy();
      });

      it('keeps the seat for the last person when COM takes over an idle turn', async () => {
        const players = [
          makeRoomPlayer('mine', 'Mine', 0, {
            userId: 'user-mine',
            isAuthenticated: true,
            participantKey: 'user-mine',
          }),
          makeRoomPlayer('com', 'COM', 1, { isCOM: true }),
        ];
        const table = seatedTable('mine', players);
        const gameState = await seatGamePlayers(players);
        gameState.getState().gamePhase = 'play';
        connect(gameState, 'mine');

        await roomService.convertPlayerToCOM(roomId, asSeatId('mine'));

        expect(table.getPersistedRoom()?.players[0]).toMatchObject({
          isCOM: true,
          userId: 'user-mine',
          participantKey: 'user-mine',
        });

        const joined = await roomService.joinRoom(roomId, {
          socketId: 'socket-mine-again',
          seatId: asSeatId('stale-seat'),
          userId: 'user-mine',
          isAuthenticated: true,
          name: 'Mine',
        });

        expect(joined).toBe(true);
        expect(table.getPersistedRoom()?.players[0]).toMatchObject({
          seatId: 'mine',
          isCOM: false,
        });
      });

      describe('a seat COM took over after a disconnect', () => {
        const newcomer = (userId: string) => ({
          socketId: `socket-${userId}`,
          seatId: asSeatId(`stale-${userId}`),
          userId,
          isAuthenticated: true,
          name: userId,
        });
        const timeOut = async (others: RoomPlayer[]) => {
          const players = [
            makeRoomPlayer('away', 'Away', 0, {
              userId: 'user-away',
              isAuthenticated: true,
              participantKey: 'user-away',
            }),
            ...others,
          ];
          const table = bindRoomRepositoryToState({
            ...seatedTable('stays', players).getPersistedRoom()!,
            settings: { ...baseRoom.settings, maxPlayers: players.length },
          });
          const gameState = await seatGamePlayers(players);
          gameState.getState().gamePhase = 'play';
          connect(gameState, 'stays');
          await roomService.convertPlayerToCOM(roomId, asSeatId('away'), {
            releaseMembership: false,
            membershipMutation: {
              type: 'complete-disconnect-timeout',
              userId: 'user-away',
              expectedVersion: 1,
              transitionId: 'transition-1',
            },
          });
          return table;
        };
        const stays = () =>
          makeRoomPlayer('stays', 'Stays', 1, { userId: 'user-stays' });

        it('is offered in the lobby list, and so is a seat still waiting', async () => {
          const table = await timeOut([
            stays(),
            makeRoomPlayer('other', 'Other', 0, { userId: 'user-other' }),
          ]);
          const listed = async () => {
            roomRepository.findAll.mockResolvedValue([
              table.getPersistedRoom()!,
            ]);
            return (await roomService.listRooms())[0].joinSeatOwnerIds;
          };
          expect(await listed()).toEqual([null]);

          await roomService.joinRoom(roomId, newcomer('user-new'));
          expect(await listed()).toEqual([]);

          const gameState = await roomService.getRoomGameState(roomId);
          gameState.applyPlayerConnectionState(asSeatId('stays'), {
            socketId: '',
          });
          expect(await listed()).toEqual([null]);
          connect(gameState, 'stays');
          expect(await listed()).toEqual([]);
        });

        it('goes to a newcomer, and the owner cannot displace them', async () => {
          const table = await timeOut([stays()]);

          expect(await roomService.joinRoom(roomId, newcomer('user-new'))).toBe(
            true,
          );
          expect(table.getPersistedRoom()?.players[0]).toMatchObject({
            seatId: 'away',
            userId: 'user-new',
            participantKey: 'user-new',
            isCOM: false,
          });

          expect(
            await roomService.joinRoom(roomId, newcomer('user-away')),
          ).toBe(false);
          expect(table.getPersistedRoom()?.players[0].userId).toBe('user-new');
        });

        it('goes back to the owner when they are first', async () => {
          const table = await timeOut([stays()]);

          expect(
            await roomService.joinRoom(roomId, newcomer('user-away')),
          ).toBe(true);
          expect(table.getPersistedRoom()?.players[0]).toMatchObject({
            userId: 'user-away',
            isCOM: false,
          });
          expect(await roomService.joinRoom(roomId, newcomer('user-new'))).toBe(
            false,
          );
        });

        it('is taken only after the seats nobody owns', async () => {
          const table = await timeOut([
            stays(),
            makeRoomPlayer('com', 'COM', 1, { isCOM: true }),
          ]);

          await roomService.joinRoom(roomId, newcomer('user-new'));

          expect(table.getPersistedRoom()?.players).toMatchObject([
            { seatId: 'away', userId: 'user-away', isCOM: true },
            { seatId: 'stays' },
            { seatId: 'com', userId: 'user-new', isCOM: false },
          ]);
        });

        it('stays with its owner while the last player is disconnected', async () => {
          const table = await timeOut([stays()]);
          const gameState = await roomService.getRoomGameState(roomId);
          gameState.applyPlayerConnectionState(asSeatId('stays'), {
            socketId: '',
          });
          roomRepository.findAll.mockResolvedValue([table.getPersistedRoom()!]);

          expect((await roomService.listRooms())[0].joinSeatOwnerIds).toEqual([
            'user-away',
            null,
          ]);
          expect(await roomService.joinRoom(roomId, newcomer('user-new'))).toBe(
            false,
          );
        });

        it('stays with its owner after a restart until someone reconnects', async () => {
          const table = await timeOut([stays()]);
          const gameState = await roomService.getRoomGameState(roomId);
          gameState.getSessionUsers().length = 0;
          roomRepository.findAll.mockResolvedValue([table.getPersistedRoom()!]);

          expect((await roomService.listRooms())[0].joinSeatOwnerIds).toEqual([
            'user-away',
          ]);
          expect(await roomService.joinRoom(roomId, newcomer('user-new'))).toBe(
            false,
          );
        });

        it('stays with its owner once nobody is playing', async () => {
          await timeOut([stays()]);
          await roomService.leaveRoom(roomId, asSeatId('stays'));

          expect(await roomService.joinRoom(roomId, newcomer('user-new'))).toBe(
            false,
          );
        });
      });

      it('frees an idle seat for others while someone is still playing', async () => {
        const players = [
          makeRoomPlayer('idle', 'Idle', 0, { userId: 'user-idle' }),
          makeRoomPlayer('stays', 'Stays', 1, { userId: 'user-stays' }),
        ];
        const table = seatedTable('stays', players);
        const gameState = await seatGamePlayers(players);
        gameState.getState().gamePhase = 'play';
        connect(gameState, 'idle');
        connect(gameState, 'stays');

        await roomService.convertPlayerToCOM(roomId, asSeatId('idle'));

        expect(table.getPersistedRoom()?.players[0]).toMatchObject({
          isCOM: true,
        });
        expect(table.getPersistedRoom()?.players[0].userId).toBeFalsy();
      });

      it('gives the host to the first human who reclaims a seat while COM holds it', async () => {
        const players = [
          makeRoomPlayer('host', 'COM', 0, { isCOM: true }),
          makeRoomPlayer('returning', 'COM', 1, {
            isCOM: true,
            userId: 'user-returning',
            isAuthenticated: true,
            participantKey: 'user-returning',
          }),
        ];
        const table = seatedTable('host', players);
        await seatGamePlayers(players);
        (
          roomService as unknown as { vacantSeats: Record<string, unknown> }
        ).vacantSeats[roomId] = {
          returning: {
            roomPlayer: {
              ...table.getPersistedRoom()!.players[1],
              name: 'Returning',
            },
          },
        };

        const result = await roomService.handlePlayerReconnection(
          roomId,
          asSeatId('returning'),
          'socket-returning',
          'user-returning',
          'Returning',
        );

        expect(result).toEqual({ success: true });
        expect(table.getPersistedRoom()?.hostSeatId).toBe('returning');
      });

      // Both seats are COM below: the host seat has no human left, and the other
      // is the seat somebody is taking back.
      const comHeldTable = (reclaimed: Partial<RoomPlayer> = {}) => {
        const players = [
          makeRoomPlayer('host', 'COM', 0, { isCOM: true }),
          makeRoomPlayer('mine', 'COM', 1, { isCOM: true, ...reclaimed }),
        ];
        return { players, table: seatedTable('host', players) };
      };

      const stashVacantSeat = (seatId: string, roomPlayer: RoomPlayer) => {
        (
          roomService as unknown as {
            vacantSeats: Record<string, Record<string, unknown>>;
          }
        ).vacantSeats[roomId] = {
          [seatId]: {
            roomPlayer: { ...roomPlayer, isCOM: false },
          },
        };
      };

      it('gives the host to a player who rejoins the seat COM kept for them', async () => {
        const { players, table } = comHeldTable({
          userId: 'user-mine',
          isAuthenticated: true,
          participantKey: 'user-mine',
        });
        await seatGamePlayers(players);
        stashVacantSeat('mine', { ...players[1], name: 'Mine' });

        const joined = await roomService.joinRoom(roomId, {
          socketId: 'socket-mine',
          seatId: asSeatId('stale-seat'),
          userId: 'user-mine',
          isAuthenticated: true,
          name: 'Mine',
        });

        expect(joined).toBe(true);
        expect(table.getPersistedRoom()?.hostSeatId).toBe('mine');
      });

      it('gives the host to a newcomer who takes a COM seat', async () => {
        const { players, table } = comHeldTable();
        await seatGamePlayers(players);
        stashVacantSeat('mine', { ...players[1], name: 'Previous' });

        const joined = await roomService.joinRoom(roomId, {
          socketId: 'socket-new',
          seatId: asSeatId('new-player'),
          name: 'Newcomer',
        });

        expect(joined).toBe(true);
        expect(table.getPersistedRoom()?.hostSeatId).toBe('mine');
      });

      it('gives the host to a player restored from a vacant seat', async () => {
        const { players, table } = comHeldTable();
        await seatGamePlayers(players);
        stashVacantSeat('mine', { ...players[1], name: 'Restored' });

        const restored = await roomService.restorePlayerFromVacantSeat(
          roomId,
          asSeatId('mine'),
        );

        expect(restored).toBe(true);
        expect(table.getPersistedRoom()?.hostSeatId).toBe('mine');
      });
    });

    describe('restorePlayerFromVacantSeat', () => {
      it('should restore stored player snapshot into room and game state', async () => {
        const roomId = 'room-restore';
        const seatId = asSeatId('player-restore');

        const comPlayer: RoomPlayer = {
          socketId: 'com-0',
          seatId: asSeatId(seatId),
          name: 'COM',
          team: 0,
          hand: [],
          isCOM: true,
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: false,
          isHost: false,
          joinedAt: new Date(),
        };

        const room: Room = {
          ...baseRoom,
          id: roomId,
          players: [comPlayer],
        };

        const roomState = bindRoomRepositoryToState(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          {
            seatId: asSeatId(seatId),
            name: 'COM',
            team: 0,
            hand: [],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
        ];

        const roomSnapshot: RoomPlayer = {
          socketId: '',
          seatId: asSeatId(seatId),
          name: 'Restore Player',
          team: 1,
          hand: ['H2', 'D3'],
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: false,
          isHost: false,
          joinedAt: new Date(),
        };

        (roomService as any)['vacantSeats'][roomId] = {
          [seatId]: {
            roomPlayer: roomSnapshot,
          },
        };

        const restored = await roomService.restorePlayerFromVacantSeat(
          roomId,
          seatId,
        );

        expect(restored).toBe(true);
        const updatedRoom = roomState.getPersistedRoom();
        expect(updatedRoom?.players[0].seatId).toBe(comPlayer.seatId);
        expect(updatedRoom?.players[0].hand).toEqual([]);
        expect(gameState.getState().players[0].seatId).toBe(comPlayer.seatId);
        expect(gameState.getState().players[0].hand).toEqual([]);
        expect(gameState.getState().players[0].isPasser).toBe(false);
        expect((roomService as any)['vacantSeats'][roomId]).toBeUndefined();
      });
    });

    describe('leaveRoom token preservation', () => {
      it.each([null, 'waiting'] as const)(
        'deletes the waiting room when its last human leaves with phase %s',
        async (gamePhase) => {
          const roomId = 'room-waiting-last-human';
          const players = [
            makeRoomPlayer('host', 'Host', 0, {
              userId: 'user-host',
              isHost: true,
            }),
            makeRoomPlayer('com-1', 'COM', 1, { isCOM: true }),
            makeRoomPlayer('com-2', 'COM', 0, { isCOM: true }),
            makeRoomPlayer('com-3', 'COM', 1, { isCOM: true }),
          ];
          bindRoomRepositoryToState({
            ...baseRoom,
            id: roomId,
            hostSeatId: asSeatId('host'),
            status: RoomStatus.WAITING,
            players,
          });
          const gameState = await roomService.getRoomGameState(roomId);
          gameState.getState().gamePhase = gamePhase;
          gameState.getState().players = players.map((player) =>
            makeGamePlayer(player.seatId, player.name, player.team, {
              isCOM: player.isCOM,
            }),
          );

          expect(await roomService.leaveRoom(roomId, asSeatId('host'))).toBe(
            true,
          );
          expect(roomRepository.delete).toHaveBeenCalledWith(roomId);
        },
      );

      it('keeps a finished room for its history when its last human leaves, releasing the seat', async () => {
        const roomId = 'room-finished-last-human';
        const players = [
          makeRoomPlayer('host', 'Host', 0, {
            userId: 'user-host',
            isAuthenticated: true,
            isHost: true,
          }),
          makeRoomPlayer('com-1', 'COM', 1, { isCOM: true }),
          makeRoomPlayer('com-2', 'COM', 0, { isCOM: true }),
          makeRoomPlayer('com-3', 'COM', 1, { isCOM: true }),
        ];
        const roomState = bindRoomRepositoryToState({
          ...baseRoom,
          id: roomId,
          hostSeatId: asSeatId('host'),
          status: RoomStatus.FINISHED,
          players,
        });
        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = players.map((player) =>
          makeGamePlayer(player.seatId, player.name, player.team, {
            isCOM: player.isCOM,
          }),
        );
        gameState.registerSeatToken('user-host', asSeatId('host'));

        expect(await roomService.leaveRoom(roomId, asSeatId('host'))).toBe(
          true,
        );

        expect(roomRepository.delete).not.toHaveBeenCalled();
        const persisted = roomState.getPersistedRoom();
        expect(persisted?.status).toBe(RoomStatus.FINISHED);
        const seat = persisted?.players.find(
          (player) => player.seatId === asSeatId('host'),
        );
        expect(seat).toEqual(
          expect.objectContaining({ isCOM: true, userId: undefined }),
        );
        expect(
          persisted?.players.some((player) => player.userId === 'user-host'),
        ).toBe(false);
        expect(gameState.findPlayerByReconnectToken('user-host')).toBeNull();
        expect(gameStateRepository.persistRoomRoster).toHaveBeenLastCalledWith(
          roomId,
          expect.any(Array),
          expect.any(Object),
          expect.anything(),
          expect.objectContaining({
            type: 'release',
            seatId: asSeatId('host'),
          }),
        );
        roomRepository.findAll.mockResolvedValue(persisted ? [persisted] : []);
        expect(await roomService.listRooms()).toEqual([]);
      });

      it('should preserve team when replacing a leaving waiting-room player with a COM placeholder', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-2');

        const hostPlayer: RoomPlayer = {
          socketId: 'socket-1',
          seatId: asSeatId('player-1'),
          name: 'Host Player',
          team: 0,
          hand: [],
          isPasser: false,
          hasBroken: false,
          isReady: true,
          isHost: true,
          joinedAt: new Date(),
        };
        const leavingPlayer: RoomPlayer = {
          socketId: 'socket-2',
          seatId: asSeatId(seatId),
          name: 'Leaving Player',
          team: 1,
          hand: [],
          isPasser: false,
          hasBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date(),
        };
        const comPlayer2: RoomPlayer = {
          ...leavingPlayer,
          socketId: 'com-2',
          seatId: asSeatId('com-2'),
          name: 'COM',
          team: 0,
          isCOM: true,
          isReady: false,
        };
        const comPlayer3: RoomPlayer = {
          ...comPlayer2,
          socketId: 'com-3',
          seatId: asSeatId('com-3'),
          team: 1,
        };

        const room: Room = {
          ...baseRoom,
          status: RoomStatus.WAITING,
          players: [hostPlayer, comPlayer2, comPlayer3, leavingPlayer],
        };

        const roomState = bindRoomRepositoryToState(room);
        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          {
            seatId: asSeatId(hostPlayer.seatId),
            name: hostPlayer.name,
            team: hostPlayer.team,
            hand: [],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
          {
            seatId: asSeatId(leavingPlayer.seatId),
            name: leavingPlayer.name,
            team: leavingPlayer.team,
            hand: [],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
          makeGamePlayer(comPlayer2.seatId, comPlayer2.name, comPlayer2.team, {
            isCOM: true,
            isPasser: true,
          }),
          makeGamePlayer(comPlayer3.seatId, comPlayer3.name, comPlayer3.team, {
            isCOM: true,
            isPasser: true,
          }),
        ];
        gameState.getState().gamePhase = 'waiting';
        await roomService.leaveRoom(roomId, seatId);
        const updatedRoom = roomState.getPersistedRoom();
        const replacementCom = updatedRoom?.players.find(
          (p) => p.seatId === seatId,
        );
        expect(
          new Set(updatedRoom?.players.map((player) => player.seatId)).size,
        ).toBe(4);
        expect(replacementCom?.team).toBe(1);
        expect(
          gameState
            .getState()
            .players.find((p) => p.seatId === replacementCom?.seatId)?.team,
        ).toBe(1);
        expect(
          gameState
            .getState()
            .players.find((player) => player.seatId === seatId)?.team,
        ).toBe(1);
      });

      it('should avoid duplicate COM player ids when waiting-room state order is stale', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-2');

        const hostPlayer: RoomPlayer = {
          socketId: 'socket-1',
          seatId: asSeatId('player-1'),
          name: 'Host Player',
          team: 0,
          hand: [],
          isPasser: false,
          hasBroken: false,
          isReady: true,
          isHost: true,
          joinedAt: new Date(),
        };
        const leavingPlayer: RoomPlayer = {
          socketId: 'socket-2',
          seatId: asSeatId(seatId),
          name: 'Leaving Player',
          team: 1,
          hand: [],
          isPasser: false,
          hasBroken: false,
          isReady: true,
          isHost: false,
          joinedAt: new Date(),
        };
        const comPlayer2: RoomPlayer = {
          ...leavingPlayer,
          socketId: 'com-2',
          seatId: asSeatId('com-2'),
          name: 'COM',
          team: 0,
          isCOM: true,
          isReady: false,
        };
        const comPlayer3: RoomPlayer = {
          ...comPlayer2,
          socketId: 'com-3',
          seatId: asSeatId('com-3'),
          team: 1,
        };

        const room: Room = {
          ...baseRoom,
          status: RoomStatus.WAITING,
          players: [hostPlayer, leavingPlayer, comPlayer2, comPlayer3],
        };

        const roomState = bindRoomRepositoryToState(room);
        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().players = [
          makeGamePlayer(hostPlayer.seatId, hostPlayer.name, hostPlayer.team),
          makeGamePlayer(comPlayer2.seatId, comPlayer2.name, comPlayer2.team, {
            isCOM: true,
            isPasser: true,
          }),
          makeGamePlayer(
            leavingPlayer.seatId,
            leavingPlayer.name,
            leavingPlayer.team,
          ),
          makeGamePlayer(comPlayer3.seatId, comPlayer3.name, comPlayer3.team, {
            isCOM: true,
            isPasser: true,
          }),
        ];

        await roomService.leaveRoom(roomId, seatId);

        const updatedRoom = roomState.getPersistedRoom();
        const seatIds = updatedRoom?.players.map((player) => player.seatId);
        expect(seatIds).toContain(seatId);
        expect(new Set(seatIds).size).toBe(seatIds?.length);
        expect(
          gameState.getState().players.find((p) => p.seatId === seatId)?.isCOM,
        ).toBe(true);
      });

      it('should not remove reconnectToken when leaving during play', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');

        const player: RoomPlayer = {
          socketId: 'socket-1',
          seatId: asSeatId('player-1'),
          name: 'Test Player',
          team: 0,
          hand: ['H2', 'D3'],
          isPasser: false,
          hasBroken: false,
          isReady: true,
          isHost: true,
          joinedAt: new Date(),
        };

        const room: Room = {
          ...baseRoom,
          status: RoomStatus.PLAYING,
          players: [player],
        };

        bindRoomRepositoryToState(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameState.registerSeatToken(seatId, seatId);
        gameState.getState().players.push({
          seatId: asSeatId('player-1'),
          name: 'Test Player',
          team: 0,
          hand: ['H2', 'D3'],
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
        });

        await roomService.leaveRoom(roomId, seatId);

        expect(gameState.findPlayerByReconnectToken(seatId)?.seatId).toBe(
          seatId,
        );
      });

      it('should preserve blow-phase acted state when replacing a leaving player with COM', async () => {
        const roomId = 'room-123';
        const seatId = asSeatId('player-1');

        const player: RoomPlayer = {
          socketId: 'socket-1',
          seatId: asSeatId(seatId),
          name: 'Test Player',
          team: 0,
          hand: ['H2', 'D3'],
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
          isReady: true,
          isHost: true,
          joinedAt: new Date(),
        };

        const room: Room = {
          ...baseRoom,
          status: RoomStatus.PLAYING,
          players: [player],
        };

        roomRepository.findById.mockResolvedValue(room);

        const gameState = await roomService.getRoomGameState(roomId);
        gameState.getState().gamePhase = 'blow';
        gameState.getState().players = [
          {
            seatId: asSeatId(seatId),
            name: player.name,
            team: player.team,
            hand: [...player.hand],
            isPasser: false,
            hasBroken: false,
            hasRequiredBroken: false,
          },
        ];

        await roomService.leaveRoom(roomId, seatId);

        expect(gameState.getState().players[0].isCOM).toBe(true);
        expect(gameState.getState().players[0].isPasser).toBe(false);
      });
    });

    describe('5-Minute Timeout Logic', () => {
      it('should convert player to com after timeout callback', async () => {
        const roomId = 'test-room';
        const seatId = asSeatId('player-1');

        // Mock the room to be in playing status
        const roomState = bindRoomRepositoryToState({
          ...baseRoom,
          id: roomId,
          status: RoomStatus.PLAYING,
          players: [
            {
              socketId: 'socket-1',
              seatId: asSeatId(seatId),
              name: 'Player 1',
              hand: [],
              team: 0,
              isReady: true,
              isHost: false,
              joinedAt: new Date(),
              isPasser: false,
              hasBroken: false,
              hasRequiredBroken: false,
            } as RoomPlayer,
          ],
        });

        // Execute convertPlayerToCOM
        const result = await roomService.convertPlayerToCOM(roomId, seatId);

        expect(result).toBe(true);

        // Verify player was converted to com
        const comPlayer = roomState
          .getPersistedRoom()
          ?.players.find((player) => player.seatId === seatId);
        expect(comPlayer).toBeDefined();
        expect(comPlayer?.isCOM).toBe(true);

        // Verify vacantSeats contains the player's data
        /* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
        expect((roomService as any)['vacantSeats'][roomId]).toBeDefined();
        expect(
          Object.keys((roomService as any)['vacantSeats'][roomId]),
        ).toEqual([seatId]);
        const vacantSeat = Object.values(
          (roomService as any)['vacantSeats'][roomId],
        )[0] as any;
        expect(vacantSeat.roomPlayer.seatId).toBe(seatId);
        /* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
      });
    });
  });
});
