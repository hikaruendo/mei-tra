import { WatchRoomUseCase } from '../watch-room.use-case';
import { IRoomService } from '../../services/interfaces/room-service.interface';
import {
  BlowState,
  DomainPlayer,
  GameState,
  Team,
} from '../../types/game.types';
import { TransportPlayer } from '../../adapters/player-adapters';
import { asSeatId } from '../../types/identity.types';
import { Room, RoomStatus } from '../../types/room.types';

describe('WatchRoomUseCase', () => {
  const player = (seatId: string, team: Team, hand: string[]) => ({
    socketId: `${seatId}-socket`,
    seatId: asSeatId(seatId),
    name: seatId,
    userId: seatId,
    isAuthenticated: true,
    team,
    hand,
    isPasser: false,
    isReady: true,
    isHost: seatId === 'p1',
    joinedAt: new Date(),
  });

  const room = (overrides: Partial<Room> = {}): Room => ({
    id: 'room-1',
    name: 'Room 1',
    hostSeatId: asSeatId('p1'),
    status: RoomStatus.PLAYING,
    players: [
      player('p1', 0, ['A♠', 'K♠']),
      player('p2', 1, ['A♥', 'K♥']),
      player('p3', 0, ['A♦', 'K♦']),
      player('p4', 1, ['A♣', 'K♣']),
    ],
    settings: {
      maxPlayers: 4,
      isPrivate: false,
      password: null,
      pointsToWin: 5,
      allowSpectators: true,
    },
    createdAt: new Date(),
    updatedAt: new Date(),
    lastActivityAt: new Date(),
    ...overrides,
  });

  const blowState = (): BlowState => ({
    currentTrump: 'herz',
    currentHighestDeclaration: null,
    declarations: [],
    actionHistory: [],
    lastPasserSeatId: null,
    isRoundCancelled: false,
    currentBlowIndex: 0,
  });

  const gameState = (roomValue: Room): GameState => ({
    players: roomValue.players.map((roomPlayer) => ({
      seatId: roomPlayer.seatId,
      name: roomPlayer.name,
      team: roomPlayer.team,
      hand: [...roomPlayer.hand],
      isPasser: false,
      hasBroken: false,
      hasRequiredBroken: false,
    })),
    deck: [],
    currentSeatId: asSeatId(roomValue.players[0].seatId),
    gamePhase: 'play',
    blowState: blowState(),
    playState: {
      currentField: null,
      negriCard: 'A♠',
      neguri: {},
      fields: [],
      lastWinnerSeatId: null,
      openDeclared: false,
      openDeclarerSeatId: null,
    },
    teamScores: {
      0: { play: 0, total: 0 },
      1: { play: 0, total: 0 },
    },
    teamScoreRecords: { 0: [], 1: [] },
    roundNumber: 1,
    pointsToWin: roomValue.settings.pointsToWin,
  });

  const createUseCase = (
    roomValue: Room,
    mutateState?: (state: GameState) => void,
    disconnected?: string,
  ) => {
    const state = gameState(roomValue);
    mutateState?.(state);
    const roomGameState = {
      getState: jest.fn(() => state),
      getPlayerConnectionState: jest.fn((seatId: string) => ({
        socketId: seatId === disconnected ? '' : `socket-${seatId}`,
      })),
      getTransportPlayers: jest.fn(
        (players: DomainPlayer[]): TransportPlayer[] =>
          players.map((domainPlayer) => ({
            socketId: `${domainPlayer.seatId}-socket`,
            seatId: asSeatId(domainPlayer.seatId),
            name: domainPlayer.name,
            userId: domainPlayer.seatId,
            isAuthenticated: true,
            team: domainPlayer.team,
            handCount: domainPlayer.hand.length,
            isPasser: domainPlayer.isPasser,
            hasBroken: domainPlayer.hasBroken,
            hasRequiredBroken: domainPlayer.hasRequiredBroken,
          })),
      ),
    };
    const roomService = {
      getRoom: jest.fn().mockResolvedValue(roomValue),
      getRoomGameState: jest.fn().mockResolvedValue(roomGameState),
    } as Partial<IRoomService> as IRoomService;

    return new WatchRoomUseCase(roomService);
  };

  it('projects the canonical match identity into a completed spectator snapshot', async () => {
    const useCase = createUseCase(room(), (state) => {
      state.matchId = 'match-1' as NonNullable<GameState['matchId']>;
      state.gameOver = {
        winner: 'Team 0',
        winningTeam: 0,
        finalScores: state.teamScores,
      };
    });
    const result = await useCase.execute({ roomId: 'room-1' });
    expect(result.data?.gameState.matchId).toBe('match-1');
    expect(result.data?.gameState.gameOver?.matchId).toBe('match-1');
  });

  it('returns a spectator snapshot with hands for perspective switching', async () => {
    const roomValue = room();
    const useCase = createUseCase(roomValue);

    const result = await useCase.execute({ roomId: roomValue.id });

    expect(result.success).toBe(true);
    expect(result.data?.gameState.isSpectator).toBe(true);
    expect(result.data?.gameState.youSeatId).toBeNull();
    expect(result.data?.gameState.negriCard).toBe('A♠');
    const players = result.data?.gameState.players ?? [];
    expect(players.map((p) => p.handCount)).toEqual([2, 2, 2, 2]);
    expect(
      players.map((p) => result.data?.gameState.spectatorHands?.[p.seatId]),
    ).toEqual([
      ['A♠', 'K♠'],
      ['A♥', 'K♥'],
      ['A♦', 'K♦'],
      ['A♣', 'K♣'],
    ]);
  });

  it('does not tell a spectator who holds a broken or four-jack hand', async () => {
    const useCase = createUseCase(room(), (state) => {
      state.players[1].hasBroken = true;
      state.players[2].hasRequiredBroken = true;
    });

    const result = await useCase.execute({ roomId: 'room-1' });

    expect(result.data?.gameState.players).toHaveLength(4);
    for (const seat of result.data?.gameState.players ?? []) {
      expect(seat).toMatchObject({
        hasBroken: false,
        hasRequiredBroken: false,
      });
    }
  });

  it.each([null, 'waiting'] as const)(
    'rejects a waiting room whose phase is %s',
    async (gamePhase) => {
      const roomValue = room({ status: RoomStatus.WAITING });
      const useCase = createUseCase(roomValue, (state) => {
        state.gamePhase = gamePhase;
        state.currentSeatId = null;
      });

      expect(await useCase.execute({ roomId: roomValue.id })).toEqual({
        success: false,
        error: 'Game is not active',
        returnToLobby: true,
      });
      expect(await useCase.buildSnapshot(roomValue.id)).toBeNull();
    },
  );

  it('offers a seat that is still waiting for its disconnected player', async () => {
    const full = createUseCase(room());
    expect((await full.buildSnapshot('room-1'))?.joinSeatOwnerIds).toEqual([]);

    const waiting = createUseCase(room(), undefined, 'p2');
    expect((await waiting.buildSnapshot('room-1'))?.joinSeatOwnerIds).toEqual([
      null,
    ]);
  });

  it('opens held COM seats to everyone while someone is playing', async () => {
    const roomValue = room();
    const [p1, p2, p3, p4] = roomValue.players;
    roomValue.players = [
      p1,
      { ...p2, isCOM: true, userId: 'absent-user' },
      p3,
      p4,
    ];

    const playing = await createUseCase(roomValue).buildSnapshot('room-1');
    expect(playing?.joinSeatOwnerIds).toEqual([null]);
  });

  it('tells spectators which COM seats are free and which are held once nobody is playing', async () => {
    const roomValue = room();
    const [p1, p2] = roomValue.players;
    roomValue.players = [
      { ...p1, isCOM: true, userId: 'absent-user' },
      { ...p2, isCOM: true, userId: undefined },
    ];

    const playing = await createUseCase(roomValue).buildSnapshot('room-1');
    expect(playing?.joinSeatOwnerIds).toEqual(['absent-user', null]);

    const finished = await createUseCase({
      ...roomValue,
      status: RoomStatus.FINISHED,
    }).buildSnapshot('room-1');
    expect(finished?.joinSeatOwnerIds).toEqual([]);
  });

  it('rejects rooms that do not allow spectators', async () => {
    const roomValue = room({
      settings: {
        ...room().settings,
        allowSpectators: false,
      },
    });
    const useCase = createUseCase(roomValue);

    await expect(useCase.execute({ roomId: roomValue.id })).resolves.toEqual({
      success: false,
      error: 'Spectators are not allowed',
    });
  });

  it('includes only explicitly revealed hands in the spectator reveal projection', async () => {
    const roomValue = room();
    const useCase = createUseCase(roomValue, (state) => {
      state.playState!.revealedHands = { [asSeatId('p1')]: ['A♠', 'K♠'] };
    });

    const result = await useCase.execute({ roomId: roomValue.id });

    expect(result.success).toBe(true);
    expect(result.data?.gameState.revealedHands).toEqual({
      p1: ['A♠', 'K♠'],
    });
  });
});
