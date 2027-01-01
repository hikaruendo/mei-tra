import { GameEventLogService } from '../services/game-event-log.service';
import { IGameHistoryRepository } from '../repositories/interfaces/game-history.repository.interface';
import { GameHistoryController } from './game-history.controller';
import { IRoomRepository } from '../repositories/interfaces/room.repository.interface';
import { Room, RoomStatus } from '../types/room.types';
import { AuthenticatedUser } from '../types/user.types';
import { IGetGameHistoryUseCase } from '../use-cases/interfaces/get-game-history.use-case.interface';
import { asSeatId } from '../types/identity.types';
import type { GameParticipant } from '../types/game-participant.types';
import type { RoomMembershipReplayEvent } from '../types/room-membership.types';
import { RoomMembershipService } from '../services/room-membership.service';
import { GameHistoryMembershipLogService } from '../services/game-history-membership-log.service';

describe('GameHistoryController', () => {
  const actorSeatId = asSeatId('11111111-1111-4111-8111-111111111111');
  const currentUser = {
    id: 'user-1',
    email: 'user@example.com',
    isAnonymous: false,
    profile: {
      id: 'user-1',
      username: 'user',
      displayName: 'User',
      createdAt: new Date('2026-04-16T00:00:00.000Z'),
      updatedAt: new Date('2026-04-16T00:00:00.000Z'),
      lastSeenAt: new Date('2026-04-16T00:00:00.000Z'),
      gamesPlayed: 0,
      gamesWon: 0,
      totalScore: 0,
      preferences: {
        notifications: true,
        sound: true,
        theme: 'light' as const,
        fontSize: 'standard' as const,
      },
    },
  } satisfies AuthenticatedUser;

  const room = {
    id: 'room-1',
    name: 'Room 1',
    hostSeatId: asSeatId('player-1'),
    status: RoomStatus.FINISHED,
    players: [
      {
        socketId: 'socket-1',
        seatId: asSeatId('player-1'),
        userId: 'user-1',
        isAuthenticated: true,
        name: 'Player 1',
        hand: [],
        team: 0 as const,
        isPasser: false,
        hasBroken: false,
        hasRequiredBroken: false,
        isReady: true,
        isHost: true,
        joinedAt: new Date('2026-04-16T00:00:00.000Z'),
      },
    ],
    settings: {
      maxPlayers: 4,
      isPrivate: false,
      password: null,
      pointsToWin: 10,
      allowSpectators: false,
      teamNames: { 0: '111', 1: '222' },
    },
    createdAt: new Date('2026-04-16T00:00:00.000Z'),
    updatedAt: new Date('2026-04-16T00:00:00.000Z'),
    lastActivityAt: new Date('2026-04-16T00:00:00.000Z'),
  } satisfies Room;

  const defaultParticipants: GameParticipant[] = [
    {
      roomId: room.id,
      seatId: room.players[0].seatId,
      userId: currentUser.id,
      playerName: room.players[0].name,
      team: room.players[0].team,
      joinedAt: room.players[0].joinedAt,
    },
  ];

  const createRoomRepository = (
    nextRoom: Room | null = room,
    gameParticipants: GameParticipant[] = defaultParticipants,
  ) =>
    ({
      findById: jest.fn().mockResolvedValue(nextRoom),
      findGameParticipants: jest.fn().mockResolvedValue(gameParticipants),
      findHistoryMatchAccessByUser: jest
        .fn()
        .mockResolvedValue([{ matchId: 'state-1', status: 'in_progress' }]),
      findMatchPeriodsByRoomId: jest.fn().mockResolvedValue([]),
      findHistoryViewerSeatId: jest.fn().mockResolvedValue(null),
    }) as unknown as jest.Mocked<IRoomRepository>;

  const createRoomMembershipService = (
    replayEvents: RoomMembershipReplayEvent[] = [],
  ) =>
    ({
      listReplayEventsForRoom: jest.fn().mockResolvedValue(replayEvents),
    }) as unknown as jest.Mocked<RoomMembershipService>;

  const createController = (
    getGameHistoryUseCase: IGetGameHistoryUseCase,
    roomRepository: jest.Mocked<IRoomRepository>,
    roomMembershipService = createRoomMembershipService(),
  ) =>
    new GameHistoryController(
      getGameHistoryUseCase,
      roomRepository,
      roomMembershipService,
      new GameHistoryMembershipLogService(),
    );

  it('names each COM by its seat, and keeps people who left their seat to one', async () => {
    const seat = (index: number) => asSeatId(`seat-${index}`);
    const com = (index: number) => ({
      ...room.players[0],
      seatId: seat(index),
      name: `COM ${index}`,
      isCOM: true,
      userId: undefined,
    });
    const participant = (
      index: number,
      userId: string | null,
      playerName: string,
    ): GameParticipant => ({
      ...defaultParticipants[0],
      seatId: seat(index),
      userId,
      playerName,
    });
    const useCase: IGetGameHistoryUseCase = {
      execute: jest.fn(),
      replay: jest.fn(),
      summarize: jest.fn().mockResolvedValue({ playerNames: {} }),
    };
    const controller = createController(
      useCase,
      createRoomRepository(
        { ...room, players: [room.players[0], com(1), com(2), com(3)] },
        [
          ...defaultParticipants,
          participant(1, null, 'COM'),
          participant(2, 'user-2', 'あかり'),
          participant(3, null, 'Deleted user'),
        ],
      ),
    );

    await controller.summarizeByRoomId('room-1', {}, currentUser);

    expect(useCase.summarize).toHaveBeenCalledWith(
      'room-1',
      expect.anything(),
      expect.objectContaining({
        'seat-1': 'COM 1',
        'seat-2': 'あかり',
        'seat-3': 'Deleted user',
      }),
    );
  });

  it('returns the room history from the use-case', async () => {
    const history = [
      {
        id: 'history-1',
        roomId: 'room-1',
        gameStateId: 'state-1',
        actionType: 'game_started' as const,
        seatId: null,
        actionData: {},
        timestamp: new Date('2026-04-16T00:00:00.000Z'),
      },
    ];

    const getGameHistoryUseCase: IGetGameHistoryUseCase = {
      execute: jest.fn().mockResolvedValue(history),
      replay: jest.fn(),
      summarize: jest.fn(),
    };
    const roomRepository = createRoomRepository();

    const controller = createController(getGameHistoryUseCase, roomRepository);

    await expect(
      controller.listByRoomId('room-1', {}, currentUser),
    ).resolves.toEqual(history);
    expect(roomRepository.findById).toHaveBeenCalledWith('room-1');
    expect(getGameHistoryUseCase.execute).toHaveBeenCalledWith('room-1', {
      actionType: undefined,
      limit: undefined,
      actorSeatId: undefined,
      roundNumber: undefined,
      since: undefined,
      until: undefined,
    });
  });

  it('builds summary queries from request params', async () => {
    const summary = {
      roomId: 'room-1',
      totalEntries: 2,
      byActionType: { game_started: 1, card_played: 1 },
      actorSeatIds: [asSeatId('player-1')],
      playerNames: { 'player-1': 'Player One' },
      status: 'in_progress' as const,
      winningTeam: null,
      lastActionType: 'card_played' as const,
      roundNumbers: [1],
      firstTimestamp: new Date('2026-04-16T00:00:00.000Z'),
      lastTimestamp: new Date('2026-04-16T00:05:00.000Z'),
    };

    const getGameHistoryUseCase: IGetGameHistoryUseCase = {
      execute: jest.fn(),
      replay: jest.fn(),
      summarize: jest.fn().mockResolvedValue(summary),
    };
    const roomRepository = createRoomRepository();

    const controller = createController(getGameHistoryUseCase, roomRepository);

    await expect(
      controller.summarizeByRoomId(
        'room-1',
        {
          actionType: 'card_played',
          actorSeatId,
          roundNumber: '2',
          since: '2026-04-16T00:00:00.000Z',
          until: '2026-04-16T01:00:00.000Z',
          limit: '10',
        },
        currentUser,
      ),
    ).resolves.toEqual({
      ...summary,
      teamNames: { 0: '111', 1: '222' },
    });

    expect(getGameHistoryUseCase.summarize).toHaveBeenCalledWith(
      'room-1',
      {
        actionType: 'card_played',
        actorSeatId,
        roundNumber: 2,
        since: new Date('2026-04-16T00:00:00.000Z'),
        until: new Date('2026-04-16T01:00:00.000Z'),
        limit: 10,
      },
      {
        'player-1': 'Player 1',
      },
    );
    expect(roomRepository.findHistoryMatchAccessByUser).not.toHaveBeenCalled();
  });

  it('uses the historical participant after the current seat becomes COM', async () => {
    const summary = {
      roomId: 'room-1',
      totalEntries: 1,
      byActionType: { game_over: 1 },
      actorSeatIds: [room.players[0].seatId],
      playerNames: {},
      status: 'completed' as const,
      winningTeam: 0,
      lastActionType: 'game_over' as const,
      roundNumbers: [1],
      firstTimestamp: new Date('2026-04-16T00:00:00.000Z'),
      lastTimestamp: new Date('2026-04-16T00:05:00.000Z'),
    };
    const getGameHistoryUseCase: IGetGameHistoryUseCase = {
      execute: jest.fn(),
      replay: jest.fn(),
      summarize: jest.fn().mockResolvedValue(summary),
    };
    const roomRepository = createRoomRepository({
      ...room,
      players: [
        {
          ...room.players[0],
          userId: undefined,
          isAuthenticated: false,
          isCOM: true,
          name: 'COM',
        },
      ],
    });
    const controller = createController(getGameHistoryUseCase, roomRepository);

    await expect(
      controller.summarizeByRoomId('room-1', {}, currentUser),
    ).resolves.toEqual({
      ...summary,
      teamNames: { 0: '111', 1: '222' },
    });
    expect(getGameHistoryUseCase.summarize).toHaveBeenCalledWith(
      'room-1',
      expect.any(Object),
      { 'player-1': 'Player 1' },
    );
  });

  it('allows an authenticated spectator to read active room history', async () => {
    const summary = {
      roomId: 'room-1',
      totalEntries: 1,
      byActionType: { card_played: 1 },
      actorSeatIds: [asSeatId('player-1')],
      playerNames: { 'player-1': 'Player 1' },
      status: 'in_progress' as const,
      winningTeam: null,
      lastActionType: 'card_played' as const,
      roundNumbers: [1],
      firstTimestamp: new Date('2026-04-16T00:00:00.000Z'),
      lastTimestamp: new Date('2026-04-16T00:05:00.000Z'),
    };
    const getGameHistoryUseCase: IGetGameHistoryUseCase = {
      execute: jest.fn(),
      replay: jest.fn(),
      summarize: jest.fn().mockResolvedValue(summary),
    };
    const roomRepository = createRoomRepository(
      {
        ...room,
        status: RoomStatus.PLAYING,
        settings: { ...room.settings, allowSpectators: true },
        players: [
          {
            ...room.players[0],
            userId: 'other-user',
          },
        ],
      },
      [],
    );
    const controller = createController(getGameHistoryUseCase, roomRepository);

    await expect(
      controller.summarizeByRoomId('room-1', {}, currentUser),
    ).resolves.toEqual({
      ...summary,
      teamNames: { 0: '111', 1: '222' },
    });
    expect(getGameHistoryUseCase.summarize).toHaveBeenCalledWith(
      'room-1',
      {
        actionType: undefined,
        limit: undefined,
        actorSeatId: undefined,
        roundNumber: undefined,
        since: undefined,
        until: undefined,
      },
      { 'player-1': 'Player 1' },
    );
  });

  it('shows every participant hand only for a completed match, including redeals', async () => {
    const start = {
      id: 'deal',
      roomId: 'room-1',
      gameStateId: 'state-1',
      actionType: 'game_started',
      actorSeatId: null,
      actionData: {
        startingHandsBySeatId: {
          'player-1': ['A♠'],
          'player-2': ['K♥'],
          'player-3': ['9♦'],
          'player-4': ['7♣'],
        },
      },
      timestamp: new Date(),
    };
    const end = {
      ...start,
      id: 'end',
      actionType: 'game_over',
      actionData: {},
    };
    const redeal = {
      ...start,
      id: 'redeal',
      actionType: 'broken_hand_revealed',
      actionData: {
        startingHandsBySeatId: { 'player-1': ['A♣'], 'player-2': ['K♦'] },
      },
    };
    const round = {
      roundNumber: 1,
      startedAt: new Date(),
      endedAt: new Date(),
      actionTypes: ['game_started'],
      actorSeatIds: [],
      entries: [start, redeal, end],
      events: [],
    };
    const useCase = {
      execute: jest.fn(),
      summarize: jest.fn(),
      replay: jest.fn().mockResolvedValue({
        roomId: 'room-1',
        totalEntries: 3,
        rounds: [round],
      }),
    };
    const repository = createRoomRepository();
    repository.findHistoryMatchAccessByUser.mockResolvedValue([
      { matchId: 'state-1', status: 'completed' },
    ]);
    const controller = createController(useCase, repository);
    const result = await controller.replayByRoomId('room-1', {}, currentUser);
    const previousFlag = process.env.GAME_HISTORY_ALL_HANDS_ENABLED;
    try {
      process.env.GAME_HISTORY_ALL_HANDS_ENABLED = 'false';
      expect(
        (await controller.replayByRoomId('room-1', {}, currentUser)).rounds[0]
          .handSnapshots,
      ).toBeUndefined();
    } finally {
      if (previousFlag === undefined)
        delete process.env.GAME_HISTORY_ALL_HANDS_ENABLED;
      else process.env.GAME_HISTORY_ALL_HANDS_ENABLED = previousFlag;
    }
    const snapshots = result.rounds[0].handSnapshots!;
    expect(snapshots).toHaveLength(2);
    expect(snapshots[0]).toMatchObject({ eventId: 'deal', redealt: false });
    expect(
      snapshots[0].hands.map(({ seatId, cards }) => ({ seatId, cards })),
    ).toEqual([
      { seatId: 'player-1', cards: ['A♠'] },
      { seatId: 'player-2', cards: ['K♥'] },
      { seatId: 'player-3', cards: ['9♦'] },
      { seatId: 'player-4', cards: ['7♣'] },
    ]);
    expect(snapshots[1]).toMatchObject({ eventId: 'redeal', redealt: true });
    expect(snapshots[1].hands[1].cards).toEqual(['K♦']);
    expect(JSON.stringify(result.rounds[0].entries)).not.toContain(
      'startingHandsBySeatId',
    );
    const newcomerRepository = createRoomRepository(room, []);
    newcomerRepository.findHistoryMatchAccessByUser.mockResolvedValue([]);
    const newcomerController = createController(useCase, newcomerRepository);
    expect(
      (await newcomerController.replayByRoomId('room-1', {}, currentUser))
        .rounds[0].handSnapshots ?? [],
    ).toEqual([]);

    repository.findHistoryMatchAccessByUser.mockResolvedValue([]);
    useCase.replay.mockResolvedValue({
      roomId: 'room-1',
      totalEntries: 1,
      rounds: [{ ...round, entries: [start] }],
    });
    expect(
      (await controller.replayByRoomId('room-1', {}, currentUser)).rounds[0]
        .handSnapshots ?? [],
    ).toEqual([]);
    repository.findHistoryMatchAccessByUser.mockResolvedValue([
      {
        matchId: 'previous-match-state',
        status: 'completed',
      },
    ]);
    useCase.replay.mockResolvedValue({
      roomId: 'room-1',
      totalEntries: 2,
      rounds: [
        {
          ...round,
          entries: [start, { ...end, gameStateId: 'previous-match-state' }],
        },
      ],
    });
    expect(
      (await controller.replayByRoomId('room-1', {}, currentUser)).rounds[0]
        .handSnapshots ?? [],
    ).toEqual([]);
  });

  it('does not expose starting hands to spectators', async () => {
    const replay = {
      roomId: 'room-1',
      totalEntries: 1,
      rounds: [
        {
          roundNumber: 1,
          startedAt: new Date('2026-04-16T00:00:00.000Z'),
          endedAt: null,
          actionTypes: ['game_started' as const],
          actorSeatIds: [],
          entries: [
            {
              id: 'history-1',
              roomId: 'room-1',
              gameStateId: 'state-1',
              actionType: 'game_started' as const,
              seatId: 'player-1',
              actionData: {
                startingHandsBySeatId: { 'player-1': ['S-A'] },
              },
              timestamp: new Date('2026-04-16T00:00:00.000Z'),
            },
          ],
          events: [
            {
              id: 'history-1',
              timestamp: new Date('2026-04-16T00:00:00.000Z'),
              actionType: 'game_started' as const,
              kind: 'lifecycle' as const,
              seatId: 'player-1',
              roundNumber: 1,
              gamePhase: 'blow' as const,
              summary: 'Game started',
              details: {},
              detailItems: [],
              actionData: {
                startingHandsBySeatId: { 'player-1': ['S-A'] },
              },
            },
          ],
        },
      ],
    };
    const getGameHistoryUseCase: IGetGameHistoryUseCase = {
      execute: jest.fn(),
      replay: jest.fn().mockResolvedValue(replay),
      summarize: jest.fn(),
    };
    const roomRepository = createRoomRepository(
      {
        ...room,
        status: RoomStatus.PLAYING,
        settings: { ...room.settings, allowSpectators: true },
        players: [
          {
            ...room.players[0],
            userId: 'other-user',
          },
        ],
      },
      [],
    );
    const controller = createController(getGameHistoryUseCase, roomRepository);

    await expect(
      controller.replayByRoomId('room-1', {}, currentUser),
    ).resolves.toEqual(
      expect.objectContaining({
        rounds: [
          expect.objectContaining({
            viewerStartingHand: [],
            entries: [expect.objectContaining({ actionData: {} })],
            events: [expect.objectContaining({ actionData: {} })],
          }),
        ],
      }),
    );
  });

  it('returns replay groups from the use-case', async () => {
    const replay = {
      roomId: 'room-1',
      totalEntries: 1,
      rounds: [
        {
          roundNumber: 1,
          startedAt: new Date('2026-04-16T00:00:00.000Z'),
          endedAt: new Date('2026-04-16T00:00:00.000Z'),
          actionTypes: ['game_started' as const],
          actorSeatIds: [],
          entries: [
            {
              id: 'history-1',
              roomId: 'room-1',
              gameStateId: 'state-1',
              actionType: 'game_started' as const,
              seatId: 'player-1',
              actionData: {
                startingHandsBySeatId: {
                  'player-1': ['S-A', 'H-9'],
                  'player-2': ['D-5'],
                },
              },
              timestamp: new Date('2026-04-16T00:00:00.000Z'),
            },
          ],
          events: [
            {
              id: 'history-1',
              timestamp: new Date('2026-04-16T00:00:00.000Z'),
              actionType: 'game_started' as const,
              kind: 'lifecycle' as const,
              seatId: 'player-1',
              roundNumber: 1,
              gamePhase: 'blow' as const,
              summary: 'Game started',
              details: {
                firstBlowSeatId: 'player-1',
                startedBySeatId: 'player-1',
                pointsToWin: 10,
              },
              detailItems: [],
              actionData: {
                startingHandsBySeatId: {
                  'player-1': ['S-A', 'H-9'],
                  'player-2': ['D-5'],
                },
              },
            },
          ],
        },
      ],
    };

    const getGameHistoryUseCase: IGetGameHistoryUseCase = {
      execute: jest.fn(),
      replay: jest.fn().mockResolvedValue(replay),
      summarize: jest.fn(),
    };
    const roomRepository = createRoomRepository();

    const controller = createController(getGameHistoryUseCase, roomRepository);

    await expect(
      controller.replayByRoomId('room-1', { limit: '5' }, currentUser),
    ).resolves.toEqual({
      ...replay,
      rounds: [
        expect.objectContaining({
          viewerStartingHand: ['S-A', 'H-9'],
          entries: [
            expect.objectContaining({
              actionData: {
                viewerStartingHand: ['S-A', 'H-9'],
              },
            }),
          ],
          events: [
            expect.objectContaining({
              actionData: {
                viewerStartingHand: ['S-A', 'H-9'],
              },
            }),
          ],
        }),
      ],
    });
    expect(getGameHistoryUseCase.replay).toHaveBeenCalledWith(
      'room-1',
      {
        actionType: undefined,
        limit: 5,
        actorSeatId: undefined,
        roundNumber: undefined,
        since: undefined,
        until: undefined,
      },
      {
        'player-1': 'Player 1',
      },
    );
  });

  it('adds visible player join and leave events to replay rounds', async () => {
    const replay = {
      roomId: 'room-1',
      totalEntries: 1,
      rounds: [
        {
          roundNumber: 1,
          startedAt: new Date('2026-04-16T00:00:00.000Z'),
          endedAt: new Date('2026-04-16T00:10:00.000Z'),
          actionTypes: ['game_started' as const],
          actorSeatIds: [],
          entries: [],
          events: [
            {
              id: 'history-1',
              timestamp: new Date('2026-04-16T00:00:00.000Z'),
              actionType: 'game_started' as const,
              kind: 'lifecycle' as const,
              actorSeatId: room.players[0].seatId,
              roundNumber: 1,
              gamePhase: 'blow' as const,
              summary: 'Game started',
              details: {
                firstBlowSeatId: room.players[0].seatId,
                startedBySeatId: room.players[0].seatId,
                pointsToWin: 10,
              },
              detailItems: [],
              actionData: {},
            },
          ],
        },
      ],
    };
    const membershipEvents: RoomMembershipReplayEvent[] = [
      {
        id: 'membership-1',
        eventType: 'player_joined',
        userId: 'user-2',
        roomId: room.id,
        seatId: room.players[0].seatId,
        timestamp: new Date('2026-04-16T00:02:00.000Z'),
      },
      {
        id: 'membership-reconnected',
        eventType: 'player_reconnected',
        userId: 'user-2',
        roomId: room.id,
        seatId: room.players[0].seatId,
        timestamp: new Date('2026-04-16T00:02:30.000Z'),
      },
      {
        id: 'membership-2',
        eventType: 'player_left',
        userId: 'user-2',
        roomId: room.id,
        seatId: room.players[0].seatId,
        timestamp: new Date('2026-04-16T00:03:00.000Z'),
      },
    ];

    const getGameHistoryUseCase: IGetGameHistoryUseCase = {
      execute: jest.fn(),
      replay: jest.fn().mockResolvedValue(replay),
      summarize: jest.fn(),
    };
    const roomRepository = createRoomRepository(room, [
      ...defaultParticipants,
      {
        roomId: room.id,
        seatId: room.players[0].seatId,
        userId: 'user-2',
        playerName: 'Player 2',
        team: 1,
        joinedAt: new Date('2026-04-16T00:01:00.000Z'),
      },
    ]);
    const roomMembershipService = createRoomMembershipService(membershipEvents);
    const controller = createController(
      getGameHistoryUseCase,
      roomRepository,
      roomMembershipService,
    );

    const result = await controller.replayByRoomId('room-1', {}, currentUser);
    const round = result.rounds[0];
    const joinedEvent = round.events.find(
      (event) => event.actionType === 'player_joined',
    );
    const leftEvent = round.events.find(
      (event) => event.actionType === 'player_left',
    );
    const playerDetail = joinedEvent?.detailItems.find(
      (detailItem) => detailItem.labelKey === 'player',
    );
    const leftPlayerDetail = leftEvent?.detailItems.find(
      (detailItem) => detailItem.labelKey === 'player',
    );

    expect(result.totalEntries).toBe(4);
    expect(round.actionTypes).toEqual([
      'game_started',
      'player_joined',
      'player_reconnected',
      'player_left',
    ]);
    expect(round.actorSeatIds).toEqual([room.players[0].seatId]);
    expect(round.events.map((event) => event.actionType)).toEqual([
      'game_started',
      'player_joined',
      'player_reconnected',
      'player_left',
    ]);
    expect(
      round.events.find((event) => event.actionType === 'player_reconnected')
        ?.summary,
    ).toBe('Player 2 reconnected');
    expect(joinedEvent?.actorSeatId).toBe(room.players[0].seatId);
    expect(leftEvent?.actorSeatId).toBe(room.players[0].seatId);
    expect(playerDetail?.value).toEqual({
      kind: 'player',
      seatId: room.players[0].seatId,
      playerName: 'Player 2',
    });
    expect(leftPlayerDetail?.value).toEqual({
      kind: 'player',
      seatId: room.players[0].seatId,
      playerName: 'Player 2',
    });
    expect(roomMembershipService.listReplayEventsForRoom).toHaveBeenCalledWith(
      'room-1',
    );
  });

  it('sanitizes invalid query params before delegating', async () => {
    const getGameHistoryUseCase: IGetGameHistoryUseCase = {
      execute: jest.fn().mockResolvedValue([]),
      replay: jest.fn(),
      summarize: jest.fn(),
    };
    const roomRepository = createRoomRepository();

    const controller = createController(getGameHistoryUseCase, roomRepository);

    await expect(
      controller.listByRoomId(
        'room-1',
        {
          actionType: 'not-real',
          actorSeatId: 'not-a-uuid',
          limit: 'NaN',
          roundNumber: 'also-bad',
          since: 'invalid-date',
          until: 'still-invalid',
        },
        currentUser,
      ),
    ).resolves.toEqual([]);

    expect(getGameHistoryUseCase.execute).toHaveBeenCalledWith('room-1', {
      actionType: undefined,
      limit: undefined,
      actorSeatId: undefined,
      roundNumber: undefined,
      since: undefined,
      until: undefined,
    });
  });

  it('rejects users who did not participate in the room', async () => {
    const getGameHistoryUseCase: IGetGameHistoryUseCase = {
      execute: jest.fn(),
      replay: jest.fn(),
      summarize: jest.fn(),
    };
    const roomRepository = createRoomRepository(
      {
        ...room,
        players: [{ ...room.players[0], userId: 'other-user' }],
      },
      [],
    );
    const controller = createController(getGameHistoryUseCase, roomRepository);

    await expect(
      controller.summarizeByRoomId('room-1', {}, currentUser),
    ).rejects.toMatchObject({ status: 403 });
    expect(getGameHistoryUseCase.summarize).not.toHaveBeenCalled();
  });

  it('rejects an ambiguous participant identity', async () => {
    const getGameHistoryUseCase: IGetGameHistoryUseCase = {
      execute: jest.fn(),
      replay: jest.fn(),
      summarize: jest.fn(),
    };
    const roomRepository = createRoomRepository(room, [
      defaultParticipants[0],
      {
        ...defaultParticipants[0],
        seatId: asSeatId('player-duplicate'),
      },
    ]);
    const controller = createController(getGameHistoryUseCase, roomRepository);

    await expect(
      controller.listByRoomId('room-1', {}, currentUser),
    ).rejects.toThrow('Cannot access another user game history');
    expect(getGameHistoryUseCase.execute).not.toHaveBeenCalled();
  });

  it('returns 404 when the room does not exist', async () => {
    const getGameHistoryUseCase: IGetGameHistoryUseCase = {
      execute: jest.fn(),
      replay: jest.fn(),
      summarize: jest.fn(),
    };
    const roomRepository = createRoomRepository(null);
    const controller = createController(getGameHistoryUseCase, roomRepository);

    await expect(
      controller.replayByRoomId('missing-room', {}, currentUser),
    ).rejects.toMatchObject({ status: 404 });
    expect(getGameHistoryUseCase.replay).not.toHaveBeenCalled();
  });

  describe('with a matchId', () => {
    const firstMatchId = '22222222-2222-4222-8222-222222222222';
    const rematchId = '33333333-3333-4333-8333-333333333333';
    const rematchSeatId = asSeatId('player-2');
    const twoSeatRoom: Room = {
      ...room,
      status: RoomStatus.PLAYING,
      players: [
        { ...room.players[0] },
        {
          ...room.players[0],
          seatId: rematchSeatId,
          userId: undefined,
          isCOM: true,
          name: 'COM',
          seatIndex: 1,
        },
      ],
    };
    const periods = [
      {
        matchId: firstMatchId,
        status: 'completed' as const,
        startedAt: new Date('2026-12-17T13:35:00.000Z'),
        completedAt: new Date('2026-12-17T13:43:00.000Z'),
      },
      {
        matchId: rematchId,
        status: 'in_progress' as const,
        startedAt: new Date('2026-12-17T13:43:30.000Z'),
        completedAt: null,
      },
    ];
    const repositoryForMatches = () => {
      const repository = createRoomRepository(twoSeatRoom);
      repository.findHistoryMatchAccessByUser.mockResolvedValue([
        { matchId: firstMatchId, status: 'completed' },
        { matchId: rematchId, status: 'in_progress' },
      ]);
      repository.findMatchPeriodsByRoomId.mockResolvedValue(periods);
      return repository;
    };
    const membershipEvent = (
      eventId: string,
      happenedAt: string,
    ): RoomMembershipReplayEvent => ({
      id: eventId,
      eventType: 'player_joined',
      userId: 'user-2',
      roomId: 'room-1',
      seatId: actorSeatId,
      timestamp: new Date(happenedAt),
    });

    it('summarises only that match and its membership events', async () => {
      const useCase: IGetGameHistoryUseCase = {
        execute: jest.fn(),
        replay: jest.fn(),
        summarize: jest.fn().mockResolvedValue({
          roomId: 'room-1',
          totalEntries: 0,
          byActionType: {},
          actorSeatIds: [],
          playerNames: {},
          status: 'completed',
          winningTeam: 0,
          lastActionType: null,
          roundNumbers: [],
          firstTimestamp: null,
          lastTimestamp: null,
        }),
      };
      const controller = createController(
        useCase,
        repositoryForMatches(),
        createRoomMembershipService([
          membershipEvent('during-first', '2026-12-17T13:34:00.000Z'),
          membershipEvent('during-rematch', '2026-12-17T13:50:00.000Z'),
        ]),
      );

      const summary = await controller.summarizeByRoomId(
        'room-1',
        { matchId: firstMatchId },
        currentUser,
      );

      expect(useCase.summarize).toHaveBeenCalledWith(
        'room-1',
        expect.objectContaining({ matchId: firstMatchId }),
        expect.any(Object),
      );
      expect(summary.totalEntries).toBe(1);
    });

    it('shows the starting hand of the seat the user took in that match', async () => {
      const deal = {
        id: 'deal',
        roomId: 'room-1',
        gameStateId: rematchId,
        actionType: 'game_started' as const,
        actorSeatId: null,
        actorKeySnapshot: null,
        actionData: {
          startingHandsBySeatId: {
            [room.players[0].seatId]: ['A♠'],
            [rematchSeatId]: ['K♥'],
          },
        },
        timestamp: new Date('2026-12-17T13:44:00.000Z'),
      };
      const useCase: IGetGameHistoryUseCase = {
        execute: jest.fn(),
        summarize: jest.fn(),
        replay: jest.fn().mockResolvedValue({
          roomId: 'room-1',
          totalEntries: 1,
          rounds: [
            {
              roundNumber: 1,
              startedAt: deal.timestamp,
              endedAt: null,
              actionTypes: ['game_started'],
              actorSeatIds: [],
              entries: [deal],
              events: [
                {
                  id: 'deal',
                  timestamp: deal.timestamp,
                  actionType: 'game_started' as const,
                  kind: 'lifecycle' as const,
                  actorSeatId: null,
                  roundNumber: 1,
                  gamePhase: 'blow' as const,
                  summary: 'Game started',
                  details: {
                    firstBlowSeatId: null,
                    startedBySeatId: null,
                    pointsToWin: 10,
                  },
                  detailItems: [],
                  actionData: deal.actionData,
                },
              ],
            },
          ],
        }),
      };
      const repository = repositoryForMatches();
      repository.findHistoryViewerSeatId.mockResolvedValue(rematchSeatId);
      const controller = createController(useCase, repository);

      const replay = await controller.replayByRoomId(
        'room-1',
        { matchId: rematchId },
        currentUser,
      );

      expect(useCase.replay).toHaveBeenCalledWith(
        'room-1',
        expect.objectContaining({ matchId: rematchId }),
        expect.any(Object),
      );
      expect(repository.findHistoryViewerSeatId).toHaveBeenCalledWith(
        rematchId,
        currentUser.id,
      );
      expect(replay.rounds[0].viewerStartingHand).toEqual(['K♥']);
    });

    it('uses the seat of each match when the whole room is read', async () => {
      const deal = (matchId: string) => ({
        id: `deal-${matchId}`,
        roomId: 'room-1',
        gameStateId: matchId,
        actionType: 'game_started' as const,
        actorSeatId: null,
        actorKeySnapshot: null,
        actionData: {
          startingHandsBySeatId: {
            [room.players[0].seatId]: ['A♠'],
            [rematchSeatId]: ['K♥'],
          },
        },
        timestamp: new Date('2026-12-17T13:44:00.000Z'),
      });
      const entries = ['first-match', rematchId, 'no-roster'].map(deal);
      const replay = await new GameEventLogService({
        create: jest.fn(),
        findByRoomId: jest.fn().mockResolvedValue(entries),
      } as unknown as IGameHistoryRepository).replayByRoomId('room-1');
      const repository = repositoryForMatches();
      repository.findHistoryMatchAccessByUser.mockResolvedValue(
        entries.map((entry) => ({
          matchId: entry.gameStateId,
          status: 'in_progress' as const,
        })),
      );
      repository.findHistoryViewerSeatId.mockImplementation((matchId) =>
        Promise.resolve(
          { 'first-match': room.players[0].seatId, [rematchId]: rematchSeatId }[
            matchId
          ] ?? null,
        ),
      );
      const controller = createController(
        {
          execute: jest.fn().mockResolvedValue(entries),
          summarize: jest.fn(),
          replay: jest.fn().mockResolvedValue(replay),
        },
        repository,
      );

      const result = await controller.replayByRoomId('room-1', {}, currentUser);
      expect(result.rounds.map((round) => round.viewerStartingHand)).toEqual([
        ['A♠'],
        ['K♥'],
        [],
      ]);
      const list = await controller.listByRoomId('room-1', {}, currentUser);
      expect(list.map((entry) => entry.actionData)).toEqual([
        { viewerStartingHand: ['A♠'] },
        { viewerStartingHand: ['K♥'] },
        {},
      ]);
    });

    it('rejects a match the user did not play', async () => {
      const controller = createController(
        { execute: jest.fn(), summarize: jest.fn(), replay: jest.fn() },
        repositoryForMatches(),
      );

      await expect(
        controller.replayByRoomId(
          'room-1',
          { matchId: '44444444-4444-4444-8444-444444444444' },
          currentUser,
        ),
      ).rejects.toThrow('Cannot access another user game history');
    });

    describe('without having played the match', () => {
      const deal = {
        id: 'deal',
        roomId: 'room-1',
        gameStateId: rematchId,
        actionType: 'game_started' as const,
        actorSeatId: null,
        actionData: {
          startingHandsBySeatId: { [room.players[0].seatId]: ['A♠'] },
        },
        timestamp: new Date('2026-12-17T13:44:00.000Z'),
      };
      const replayUseCase = () => ({
        execute: jest.fn(),
        summarize: jest.fn(),
        replay: jest.fn().mockResolvedValue({
          roomId: 'room-1',
          totalEntries: 1,
          rounds: [
            {
              roundNumber: 1,
              startedAt: deal.timestamp,
              endedAt: null,
              actionTypes: ['game_started'],
              actorSeatIds: [],
              entries: [deal],
              events: [deal],
            },
          ],
        }),
      });
      const spectatedRoom: Room = {
        ...room,
        status: RoomStatus.PLAYING,
        settings: { ...room.settings, allowSpectators: true },
        players: [{ ...room.players[0], userId: 'other-user' }],
      };
      const repositoryFor = (
        nextRoom: Room,
        participants: GameParticipant[],
      ) => {
        const repository = createRoomRepository(nextRoom, participants);
        repository.findHistoryMatchAccessByUser.mockResolvedValue([]);
        repository.findMatchPeriodsByRoomId.mockResolvedValue(periods);
        return repository;
      };

      it.each([
        ['a spectator', spectatedRoom, []],
        [
          'a player seated mid-match',
          { ...room, status: RoomStatus.PLAYING },
          defaultParticipants,
        ],
      ] as [string, Room, GameParticipant[]][])(
        'lets %s read the current match without any hands',
        async (_label, nextRoom, participants) => {
          const useCase = replayUseCase();
          const controller = createController(
            useCase,
            repositoryFor(nextRoom, participants),
          );

          const replay = await controller.replayByRoomId(
            'room-1',
            { matchId: rematchId },
            currentUser,
          );

          expect(useCase.replay).toHaveBeenCalledWith(
            'room-1',
            expect.objectContaining({ matchId: rematchId }),
            expect.any(Object),
          );
          expect(replay.rounds[0].viewerStartingHand).toEqual([]);
          expect(JSON.stringify(replay)).not.toContain('A♠');
        },
      );

      it('rejects a spectator reading an earlier match in the room', async () => {
        const controller = createController(
          replayUseCase(),
          repositoryFor(spectatedRoom, []),
        );

        await expect(
          controller.replayByRoomId(
            'room-1',
            { matchId: firstMatchId },
            currentUser,
          ),
        ).rejects.toThrow('Cannot access another user game history');
      });
    });

    it('ignores a matchId that is not a uuid', async () => {
      const useCase: IGetGameHistoryUseCase = {
        execute: jest.fn().mockResolvedValue([]),
        summarize: jest.fn(),
        replay: jest.fn(),
      };
      const repository = repositoryForMatches();
      const controller = createController(useCase, repository);

      await controller.listByRoomId(
        'room-1',
        { matchId: 'not-a-match' },
        currentUser,
      );

      expect(useCase.execute).toHaveBeenCalledWith(
        'room-1',
        expect.objectContaining({ matchId: undefined }),
      );
      expect(repository.findMatchPeriodsByRoomId).not.toHaveBeenCalled();
    });
  });
});
