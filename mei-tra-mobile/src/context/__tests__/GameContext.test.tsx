import type {
  ChomboResolvedPayload,
  GameStatePayload,
  OpenDeclaredPayload,
  PlayerContract,
} from '@meitra/contracts/game';
import { asSeatId } from '@meitra/contracts/ids';
import { GAME_PROTOCOL_VERSION } from '@meitra/contracts/socket';
import { PENDING_HAND_CARD_TIMEOUT_MS } from '@meitra/game-client/pending-hand-card';
import type { RoomContract, RoomPlayerContract } from '@meitra/contracts/room';
import React, { useEffect } from 'react';
import { io } from 'socket.io-client';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { AppState } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { themes } from '@/theme/themed';
import { flattenStyle } from '@/test-utils/flatten-style';

import { GameProvider, useGame } from '../GameContext';

const { colors } = themes.dark;
const mockAppStateHandlers: ((state: string) => void)[] = [];

let mockAuthValue: unknown;
const mockPlaySoundEffect = jest.fn();
let mockSocket: ReturnType<typeof createMockSocket>;
let mockStoredRoomId: string | null = null;
let mockStoredIsSpectator = false;
let mockAckResponses: Map<string, { success: boolean; error?: string }>;
let mockRoomStorage: {
  get: jest.Mock<Promise<string | null>, []>;
  getRecord: jest.Mock;
  set: jest.Mock<Promise<boolean>, [string, number?, boolean?]>;
  clear: jest.Mock<Promise<void>, []>;
};

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => mockAuthValue,
}));

jest.mock('@/hooks/useSoundEffects', () => ({
  useSoundEffects: () => mockPlaySoundEffect,
}));

jest.mock('@/lib/config', () => ({
  config: { backendUrl: 'http://localhost:3001' },
}));

jest.mock('@/lib/room-storage', () => ({
  roomStorage: (mockRoomStorage = {
    get: jest.fn(async () => mockStoredRoomId),
    getRecord: jest.fn(async () => mockStoredRoomId ? { roomId: mockStoredRoomId, isSpectator: mockStoredIsSpectator } : null),
    set: jest.fn(async (roomId: string, _now?: number, isSpectator = false) => {
      mockStoredRoomId = roomId;
      mockStoredIsSpectator = isSpectator;
      return true;
    }),
    clear: jest.fn(async () => {
      mockStoredRoomId = null;
    }),
  }),
}));

jest.mock('socket.io-client', () => ({
  io: jest.fn(() => mockSocket),
}));

jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, handler) => {
  mockAppStateHandlers.push(handler as (state: string) => void);
  return { remove: jest.fn() };
});

const flushPromises = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

interface MockTimedSocket {
  emit: jest.Mock<
    MockTimedSocket,
    [
      string,
      unknown,
      (error: Error | null, response?: { success: boolean }) => void,
    ]
  >;
}

interface MockSocket {
  id: string;
  connected: boolean;
  connect: jest.Mock<MockSocket, []>;
  disconnect: jest.Mock<MockSocket, []>;
  emit: jest.Mock<unknown, unknown[]>;
  on: jest.Mock<MockSocket, [string, (...args: unknown[]) => void]>;
  removeAllListeners: jest.Mock<MockSocket, []>;
  timeout: jest.Mock<MockTimedSocket, []>;
  trigger: (event: string, payload?: unknown) => void;
}

const createMockSocket = () => {
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const timedSocket = {} as MockTimedSocket;
  timedSocket.emit = jest.fn(
    (
      event,
      _payload,
      callback,
    ) => {
      callback(null, mockAckResponses.get(event) ?? { success: true });
      return timedSocket;
    },
  );

  const socket = {} as MockSocket;
  socket.id = 'socket-1';
  socket.connected = false;
  socket.connect = jest.fn(() => {
    socket.connected = true;
    return socket;
  });
  socket.disconnect = jest.fn(() => {
    socket.connected = false;
    return socket;
  });
  socket.emit = jest.fn();
  socket.on = jest.fn((event, handler) => {
    listeners.set(event, handler);
    return socket;
  });
  socket.removeAllListeners = jest.fn(() => {
    listeners.clear();
    return socket;
  });
  socket.timeout = jest.fn(() => timedSocket);
  socket.trigger = (event, payload) => {
    listeners.get(event)?.(payload);
  };

  return socket;
};

const player = (overrides: Partial<PlayerContract> = {}): PlayerContract => ({
  socketId: 'socket-1',
  seatId: asSeatId('player-1'),
  userId: 'user-1',
  name: 'Player 1',
  team: 0,
  handCount: 2,
  isHost: true,
  isCOM: false,
  hasRequiredBroken: false,
  ...overrides,
});

const roomPlayer = (
  overrides: Partial<RoomPlayerContract> = {},
): RoomPlayerContract => ({
  ...player(overrides),
  isReady: true,
  isHost: true,
  joinedAt: '2026-07-24T00:00:00.000Z',
  ...overrides,
});

const createRoom = (): RoomContract => ({
  id: 'room-1',
  name: 'Test Room',
  hostSeatId: asSeatId('player-1'),
  status: 'playing',
  players: [
    roomPlayer(),
    roomPlayer({ seatId: asSeatId('player-2'), userId: 'user-2', team: 1 }),
  ],
  settings: {
    maxPlayers: 4,
    isPrivate: false,
    password: null,
    pointsToWin: 5,
    allowSpectators: true,
  },
  createdAt: '2026-07-24T00:00:00.000Z',
  updatedAt: '2026-07-24T00:00:00.000Z',
  lastActivityAt: '2026-07-24T00:00:00.000Z',
});

const createGameState = (): GameStatePayload => ({
  roomId: 'room-1',
  players: [
    player(),
    player({ seatId: asSeatId('player-2'), userId: 'user-2', team: 1, handCount: 0 }),
  ],
  yourHand: ['S-3', 'H-4'],
  gamePhase: 'play',
  currentField: {
    cards: [],
    playedBySeatIds: [],
    baseCard: '',
    dealerSeatId: asSeatId('player-1'),
    isComplete: false,
  },
  currentTurnSeatId: asSeatId('player-1'),
  blowState: {
    currentTrump: 'zuppe',
    currentHighestDeclaration: null,
    declarations: [],
    actionHistory: [],
    lastPasserSeatId: null,
    isRoundCancelled: false,
    currentBlowIndex: 0,
  },
  teamScores: {
    0: { play: 0, total: 0 },
    1: { play: 0, total: 0 },
  },
  youSeatId: asSeatId('player-1'),
  isSpectator: false,
  negriCard: null,
  negriSeatId: null,
  fields: [],
  hostSeatId: asSeatId('player-1'),
  pointsToWin: 5,
});

const openDeclared = (valid: boolean): OpenDeclaredPayload =>
  valid
    ? { declarerSeatId: asSeatId('player-1'), hand: ['S-3'], valid: true }
    : {
        declarerSeatId: asSeatId('player-1'),
        hand: ['S-3'],
        valid: false,
        awardedTeam: 1,
      };

const chomboResolved = (
  overrides: Partial<ChomboResolvedPayload> = {},
): ChomboResolvedPayload => ({
  violatorSeatId: asSeatId('player-2'),
  reporterSeatId: asSeatId('player-1'),
  violationType: 'four-jack',
  isCorrect: true,
  awardedTeam: 0,
  scores: {
    0: { play: 0, total: 5 },
    1: { play: 0, total: 0 },
  },
  ...overrides,
});

interface RenderedNode {
  props: { style?: StyleProp<ViewStyle & TextStyle> };
  children: (RenderedNode | string)[] | null;
}

/** Renders the banner exactly as the room screens feed it. */
const renderBanner = (game: ReturnType<typeof useGame>) => {
  let created: ReturnType<typeof TestRenderer.create> | null = null;
  act(() => {
    created = TestRenderer.create(
      <FeedbackBanner
        error={game.recoveryNotice ? null : game.error}
        notice={game.recoveryNotice ?? game.notice}
        onDismiss={() => undefined}
      />,
    );
  });

  const renderer = created as ReturnType<typeof TestRenderer.create> | null;
  const root = (renderer?.toJSON() ?? null) as RenderedNode | null;
  act(() => renderer?.unmount());
  if (!root) return null;

  const [message] = (root.children ?? []) as RenderedNode[];
  return {
    text: ((message.children ?? []) as string[]).join(''),
    container: flattenStyle(root.props.style),
    message: flattenStyle(message.props.style),
  };
};

function CaptureGame({
  onValue,
}: {
  onValue: (value: ReturnType<typeof useGame>) => void;
}) {
  const value = useGame();
  useEffect(() => {
    onValue(value);
  }, [onValue, value]);

  return null;
}

const renderProvider = async () => {
  let latestGame: ReturnType<typeof useGame> | null = null;
  let renderer: ReturnType<typeof TestRenderer.create> | null = null;

  await act(async () => {
    renderer = TestRenderer.create(
      <GameProvider>
        <CaptureGame
          onValue={(value) => {
            latestGame = value;
          }}
        />
      </GameProvider>,
    );
    await flushPromises();
  });

  return {
    get latestGame() {
      if (!latestGame) throw new Error('Game context was not captured');
      return latestGame;
    },
    unmount: async () => {
      await act(async () => {
        renderer?.unmount();
        await flushPromises();
      });
    },
  };
};

describe('GameProvider realtime resync safety', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAppStateHandlers.length = 0;
    mockStoredRoomId = null;
    mockStoredIsSpectator = false;
    mockAckResponses = new Map();
    mockSocket = createMockSocket();
    mockPlaySoundEffect.mockClear();
    mockAuthValue = {
      user: {
        id: 'user-1',
        email: 'player@example.com',
        profile: { displayName: 'Player 1', username: 'player1' },
      },
      session: { access_token: 'session-token' },
      loading: false,
      getAccessToken: jest.fn(async () => 'fresh-token'),
    };
  });

  it('shows a revealed broken hand until the redeal', async () => {
    const screen = await renderProvider();
    const gameState = createGameState();

    await act(async () => {
      mockSocket.trigger('game-state', gameState);
      await flushPromises();
    });

    await act(async () => {
      mockSocket.trigger('broken-hand-revealed', {
        seatId: asSeatId('player-2'),
        hand: ['2♠', '3♠'],
      });
      await flushPromises();
    });
    expect(screen.latestGame.game?.revealedHands).toEqual({
      'player-2': ['2♠', '3♠'],
    });

    await act(async () => {
      mockSocket.trigger('broken', {
        nextSeatId: asSeatId('player-1'),
        players: gameState.players,
        gamePhase: 'blow',
      });
      await flushPromises();
    });
    expect(screen.latestGame.game?.revealedHands).toEqual({});

    await screen.unmount();
  });

  it('starts deal cues and sounds only for live deal events', async () => {
    const screen = await renderProvider();
    const gameState = createGameState();

    await act(async () => {
      mockSocket.trigger('game-state', gameState);
      await flushPromises();
    });
    expect(screen.latestGame.dealAnimationCue).toBeNull();
    expect(mockPlaySoundEffect).not.toHaveBeenCalled();

    await act(async () => {
      mockSocket.trigger('game-started', {
        roomId: gameState.roomId,
        players: gameState.players,
        pointsToWin: gameState.pointsToWin,
        currentTurnSeatId: gameState.currentTurnSeatId,
      });
      mockSocket.trigger('card-played', {
        seatId: asSeatId('player-2'),
        card: 'H-4',
        field: gameState.currentField,
        players: gameState.players,
        nextSeatId: asSeatId('player-1'),
      });
      mockSocket.trigger('broken', {
        nextSeatId: asSeatId('player-1'),
        players: gameState.players,
        gamePhase: 'blow',
      });
      mockSocket.trigger('round-cancelled', {
        nextDealerSeatId: asSeatId('player-1'),
        players: gameState.players,
      });
      mockSocket.trigger('new-round-started', {
        players: gameState.players,
        currentTurnSeatId: asSeatId('player-1'),
        gamePhase: 'blow',
        currentField: null,
        completedFields: [],
        negriCard: null,
        negriSeatId: null,
        revealedAgari: null,
        currentTrump: null,
        currentHighestDeclaration: null,
        blowDeclarations: [],
      });
      await flushPromises();
    });

    expect(mockPlaySoundEffect.mock.calls).toEqual([
      ['shuffle'],
      ['cardPlay'],
      ['shuffle'],
      ['shuffle'],
      ['shuffle'],
    ]);
    expect(screen.latestGame.dealAnimationCue).toMatchObject({
      token: 4,
      seatIds: gameState.players.map((player) => player.seatId),
    });
    await screen.unmount();
  });

  it('keeps every field recovery notice until it is dismissed', async () => {
    const screen = await renderProvider();

    await act(async () => {
      mockSocket.trigger('field-recovered', undefined);
      await flushPromises();
    });
    expect(screen.latestGame.recoveryNotice).toEqual({
      key: 'game.fieldRecoveryRestored',
    });

    act(() => {
      screen.latestGame.clearFeedback();
    });
    expect(screen.latestGame.recoveryNotice).toBeNull();

    await act(async () => {
      mockSocket.trigger('round-cancelled', {
        nextDealerSeatId: asSeatId('player-1'),
        players: createGameState().players,
        reason: 'field-recovery',
      });
      await flushPromises();
    });
    expect(screen.latestGame.recoveryNotice).toEqual({
      key: 'game.fieldRecoveryRedeal',
    });

    act(() => {
      screen.latestGame.clearFeedback();
    });
    expect(screen.latestGame.recoveryNotice).toBeNull();

    await screen.unmount();
  });

  it('asks for an app update when the server refuses this protocol', async () => {
    const screen = await renderProvider();

    await act(async () => {
      mockSocket.trigger(
        'connect_error',
        new Error('CLIENT_OUTDATED: アプリを最新版に更新してください / Please update the app'),
      );
      await flushPromises();
    });

    expect(screen.latestGame.error).toEqual({ key: 'game.clientOutdated' });
    await screen.unmount();
  });

  it("announces joining a game in progress in the app's own words", async () => {
    const screen = await renderProvider();

    await act(async () => {
      mockSocket.trigger('game-resumed', { message: 'Joined active game.' });
      await flushPromises();
    });

    expect(screen.latestGame.notice).toEqual({ key: 'game.joinedActiveGame' });
    await screen.unmount();
  });

  it('shows a chombo notice even when an error was never dismissed', async () => {
    const screen = await renderProvider();

    await act(async () => {
      mockSocket.trigger('game-state', createGameState());
      mockSocket.trigger('error-message', 'Not your turn');
      await flushPromises();
    });
    expect(screen.latestGame.error).not.toBeNull();

    await act(async () => {
      mockSocket.trigger('chombo-resolved', chomboResolved());
      await flushPromises();
    });

    expect(screen.latestGame.error).toBeNull();
    expect(screen.latestGame.notice).toMatchObject({
      key: 'game.chomboCorrect',
    });
    expect(screen.latestGame.game?.teamScores[0]?.total).toBe(5);
    expect(renderBanner(screen.latestGame)?.text).toContain('正しい指摘です');

    await screen.unmount();
  });

  it('gives every pro mode outcome a severity the banner paints', async () => {
    const screen = await renderProvider();

    await act(async () => {
      mockSocket.trigger('game-state', createGameState());
      await flushPromises();
    });

    const outcome = async (event: string, payload: unknown) => {
      await act(async () => {
        mockSocket.trigger(event, payload);
        await flushPromises();
      });
      return {
        notice: screen.latestGame.notice,
        banner: renderBanner(screen.latestGame),
      };
    };

    const validOpen = await outcome('open-declared', openDeclared(true));
    expect(validOpen.notice).toMatchObject({
      key: 'game.openDeclared',
      severity: 'success',
    });
    expect(validOpen.banner?.message.color).toBe(colors.success);
    expect(validOpen.banner?.container.borderColor).toBe(colors.success);

    const invalidOpen = await outcome('open-declared', openDeclared(false));
    expect(invalidOpen.notice).toMatchObject({
      key: 'game.openInvalid',
      severity: 'error',
      params: { teamName: '黒' },
    });
    // The failed open scores for the other team, which the banner names.
    expect(invalidOpen.banner?.text).toBe(
      'オープンは通りませんでした。黒 に5点入り、このラウンドは終わります',
    );
    expect(invalidOpen.banner?.message.color).toBe(colors.dangerText);
    expect(invalidOpen.banner?.container.borderColor).toBe(colors.danger);

    const correctReport = await outcome('chombo-resolved', chomboResolved());
    expect(correctReport.notice).toMatchObject({
      key: 'game.chomboCorrect',
      severity: 'success',
    });
    expect(correctReport.banner?.message.color).toBe(colors.success);

    const incorrectReport = await outcome(
      'chombo-resolved',
      chomboResolved({ isCorrect: false, awardedTeam: 1 }),
    );
    expect(incorrectReport.notice).toMatchObject({
      key: 'game.chomboIncorrect',
      severity: 'error',
    });
    expect(incorrectReport.banner?.message.color).toBe(colors.dangerText);

    // A notice without a severity keeps the neutral chrome.
    const redeal = await outcome('broken', {
      nextSeatId: asSeatId('player-1'),
      players: createGameState().players,
      gamePhase: 'blow',
    });
    expect(redeal.banner?.message.color).toBe(colors.text);
    expect(redeal.banner?.container.borderColor).toBeUndefined();

    await screen.unmount();
  });

  it('restores progress received during the first-turn reveal without hiding the turn', async () => {
    const screen = await renderProvider();
    try {
      const active = createGameState();
      await act(async () => { mockSocket.trigger('game-state', active); await flushPromises(); });
      await act(async () => {
        mockSocket.trigger('game-started', {
          roomId: active.roomId, players: active.players, pointsToWin: 5,
          currentTurnSeatId: active.players[0].seatId,
        });
        await flushPromises();
      });
      expect(screen.latestGame.firstTurnReveal).not.toBeNull();
      await act(async () => {
        mockSocket.trigger('game-state', { ...active, gamePhase: 'blow', currentTurnSeatId: active.players[0].seatId });
        await flushPromises();
      });
      expect(screen.latestGame.firstTurnReveal).not.toBeNull();
      await act(async () => { mockSocket.trigger('game-state', active); await flushPromises(); });
      expect(screen.latestGame.firstTurnReveal).toBeNull();
      expect(screen.latestGame.game?.currentTurnSeatId).toBe(active.currentTurnSeatId);
    } finally { await screen.unmount(); }
  });

  it('restores a waiting lobby after missing the completion and preparation events', async () => {
    const screen = await renderProvider();
    try {
      const active = { ...createGameState(), matchId: 'match-1' };
      await act(async () => { mockSocket.trigger('game-state', active); await flushPromises(); });
      await act(async () => { mockSocket.trigger('room-sync', { latestMatchId: 'match-1', room: { ...createRoom(), status: 'waiting' }, players: active.players }); await flushPromises(); });
      expect(screen.latestGame.gameResult).toBeNull();
      expect(screen.latestGame.game).toBeNull();
      expect(screen.latestGame.currentRoom?.id).toBe(active.roomId);
    } finally { await screen.unmount(); }
  });

  it('ignores a waiting-room update from a previous match', async () => {
    const screen = await renderProvider();
    try {
      const active = { ...createGameState(), matchId: 'match-2' };
      await act(async () => { mockSocket.trigger('game-state', active); await flushPromises(); });
      await act(async () => { mockSocket.trigger('room-sync', { latestMatchId: 'match-1', room: { ...createRoom(), status: 'waiting' }, players: [] }); await flushPromises(); });
      expect(screen.latestGame.game?.gamePhase).toBe(active.gamePhase);
      expect(screen.latestGame.game?.players).toHaveLength(active.players.length);
    } finally { await screen.unmount(); }
  });

  it('clears the spectator result and recovery record on a preparation lobby return', async () => {
    const screen = await renderProvider();
    try {
      const active = { ...createGameState(), isSpectator: true };
      await act(async () => { mockSocket.trigger('game-state', { ...active, gameOver: { winningTeam: 0, finalScores: active.teamScores } }); await flushPromises(); });
      await act(async () => { mockSocket.trigger('back-to-lobby', { reason: 'rematch-preparation' }); await flushPromises(); });
      expect(screen.latestGame.gameResult).toBeNull();
      expect(screen.latestGame.game).toBeNull();
      expect(screen.latestGame.currentRoom).toBeNull();
      expect(mockStoredRoomId).toBeNull();
    } finally { await screen.unmount(); }
  });

  it.each(['normal', 'pro'] as const)('restores a %s rematch result without game-started', async (gameMode) => {
    const screen = await renderProvider();
    try {
      const active = { ...createGameState(), gameMode };
      const outcome = {
        winner: 'Team 0', winningTeam: 0 as const,
        finalScores: { 0: { play: 2, total: 5 }, 1: { play: 1, total: 3 } },
      };
      await act(async () => { mockSocket.trigger('game-state', active); await flushPromises(); });
      await act(async () => { mockSocket.trigger('game-over', outcome); await flushPromises(); });
      const firstToken = screen.latestGame.gameResult?.token;
      await act(async () => { mockSocket.trigger('game-state', { ...active, gameOver: null }); await flushPromises(); });
      expect(screen.latestGame.gameResult).toBeNull();
      await act(async () => { mockSocket.trigger('game-over', outcome); await flushPromises(); });
      expect(screen.latestGame.gameResult?.token).toBeGreaterThan(firstToken!);
    } finally { await screen.unmount(); }
  });

  it.each([false, true])('distinguishes identical final scores by match identity (spectator=%s)', async (isSpectator) => {
    const screen = await renderProvider();
    try {
      const outcome = {
        winner: 'Team 0', winningTeam: 0 as const,
        finalScores: { 0: { play: 2, total: 5 }, 1: { play: 1, total: 3 } },
      };
      const finalState = { ...createGameState(), isSpectator, matchId: 'match-1', gameOver: outcome };
      await act(async () => { mockSocket.trigger('game-state', finalState); await flushPromises(); });
      const firstToken = screen.latestGame.gameResult?.token;
      await act(async () => { mockSocket.trigger('game-state', finalState); await flushPromises(); });
      expect(screen.latestGame.gameResult?.token).toBe(firstToken);
      await act(async () => { mockSocket.trigger('game-state', { ...finalState, matchId: 'match-2' }); await flushPromises(); });
      const nextToken = screen.latestGame.gameResult?.token;
      expect(nextToken).toBeGreaterThan(firstToken!);
      await act(async () => { mockSocket.trigger('game-over', { ...outcome, matchId: 'match-1' }); await flushPromises(); });
      expect(screen.latestGame.gameResult?.token).toBe(nextToken);
      await act(async () => { mockSocket.trigger('game-over', { ...outcome, matchId: 'match-2' }); await flushPromises(); });
      expect(screen.latestGame.gameResult?.token).toBe(nextToken);
    } finally { await screen.unmount(); }
  });

  it('captures a live result once and preserves it through room teardown', async () => {
    const screen = await renderProvider();
    const gameState = createGameState();
    const payload = {
      winner: 'Team 0',
      winningTeam: 0 as const,
      finalScores: {
        0: { play: 2, total: 5 },
        1: { play: 1, total: 3 },
      },
    };

    await act(async () => {
      mockSocket.trigger('game-state', gameState);
      await flushPromises();
    });
    mockPlaySoundEffect.mockClear();
    mockRoomStorage.clear.mockClear();

    await act(async () => {
      mockSocket.trigger('game-over', payload);
      mockSocket.trigger('game-over', payload);
      await flushPromises();
    });
    expect(screen.latestGame.gameResult).toMatchObject({
      winningTeam: 0,
      viewerRole: 'winner',
      teams: [{ team: 0, total: 5 }, { team: 1, total: 3 }],
    });
    expect(mockPlaySoundEffect.mock.calls).toEqual([['victory']]);
    expect(mockRoomStorage.clear).not.toHaveBeenCalled();

    await act(async () => {
      mockSocket.trigger('back-to-lobby');
      await flushPromises();
    });
    expect(screen.latestGame.game).toBeNull();
    expect(screen.latestGame.currentRoom).toBeNull();
    expect(screen.latestGame.gameResult?.winningTeam).toBe(0);
    await screen.unmount();
  });

  it('keeps a spectator result from the final snapshot through room teardown', async () => {
    const screen = await renderProvider();
    const finalState: GameStatePayload = {
      ...createGameState(),
      youSeatId: null,
      isSpectator: true,
      gameOver: {
        winner: 'Team 0',
        winningTeam: 0,
        finalScores: {
          0: { play: 2, total: 5 },
          1: { play: 1, total: 3 },
        },
      },
    };

    await act(async () => {
      mockSocket.trigger('game-state', finalState);
      await flushPromises();
    });
    expect(screen.latestGame.gameResult).toMatchObject({
      winningTeam: 0,
      viewerRole: 'spectator',
    });
    const resultToken = screen.latestGame.gameResult?.token;

    await act(async () => {
      mockSocket.trigger('game-state', finalState);
      mockSocket.trigger('back-to-lobby');
      await flushPromises();
    });
    expect(screen.latestGame.game).toBeNull();
    expect(screen.latestGame.gameResult?.token).toBe(resultToken);
    expect(screen.latestGame.closedRoomId).toBe('room-1');
    await screen.unmount();
  });

  it('keeps showing a failed join while a spectator goes on watching', async () => {
    const screen = await renderProvider();
    const watching: GameStatePayload = {
      ...createGameState(),
      youSeatId: null,
      isSpectator: true,
    };

    await act(async () => {
      mockSocket.trigger('connect');
      await flushPromises();
      mockSocket.trigger('game-state', watching);
      mockSocket.trigger('error-message', 'Something else');
      mockSocket.trigger('game-state', watching);
      await flushPromises();
    });
    expect(screen.latestGame.error).toBeNull();

    mockAckResponses.set('join-room', { success: false, error: 'Failed to join room' });
    await act(async () => {
      await screen.latestGame.joinRoom('room-1');
      mockSocket.trigger('game-state', watching);
      await flushPromises();
    });
    expect(screen.latestGame.error).toEqual({ key: 'serverErrors.failedToJoinRoom' });

    await act(async () => {
      mockSocket.trigger('game-state', createGameState());
      await flushPromises();
    });
    expect(screen.latestGame.error).toBeNull();
    await screen.unmount();
  });

  it('preserves the final snapshot result when back-to-lobby arrives before a render', async () => {
    const screen = await renderProvider();
    const finalState: GameStatePayload = {
      ...createGameState(),
      youSeatId: null,
      isSpectator: true,
      gameOver: {
        winner: 'Team 1',
        winningTeam: 1,
        finalScores: {
          0: { play: 0, total: 2 },
          1: { play: 5, total: 5 },
        },
      },
    };

    await act(async () => {
      mockSocket.trigger('game-state', finalState);
      mockSocket.trigger('back-to-lobby');
      await flushPromises();
    });

    expect(screen.latestGame.game).toBeNull();
    expect(screen.latestGame.gameResult).toMatchObject({
      winningTeam: 1,
      viewerRole: 'spectator',
    });
    expect(screen.latestGame.closedRoomId).toBe('room-1');
    await screen.unmount();
  });

  it.each([
    [undefined, 'normal'],
    ['strong', 'strong'],
  ] as const)('sends the computer strength %s with create-room', async (requestedStrength, sentStrength) => {
    mockAckResponses.set('create-room', { success: true, room: createRoom() } as unknown as { success: boolean });
    const screen = await renderProvider();
    await act(async () => {
      mockSocket.trigger('connect');
      await flushPromises();
    });

    let created = false;
    await act(async () => {
      created = await screen.latestGame.createRoom('Strong room', 17, 'pro', requestedStrength);
      await flushPromises();
    });

    expect(created).toBe(true);
    expect(mockSocket.timeout().emit).toHaveBeenCalledWith(
      'create-room',
      { name: 'Strong room', pointsToWin: 17, gameMode: 'pro', comStrength: sentStrength },
      expect.any(Function),
    );
    await screen.unmount();
  });

  it.each([
    [[null, 'bold', null] as const, { comPersonalities: [null, 'bold', null] }],
    [[null, null, null] as const, {}],
  ])('sends the computer personalities %j only when one is chosen', async (choices, sent) => {
    mockAckResponses.set('create-room', { success: true, room: createRoom() } as unknown as { success: boolean });
    const screen = await renderProvider();
    await act(async () => {
      mockSocket.trigger('connect');
      await flushPromises();
    });
    await act(async () => {
      await screen.latestGame.createRoom('Room', 17, 'pro', 'strong', [...choices]);
      await flushPromises();
    });
    expect(mockSocket.timeout().emit).toHaveBeenCalledWith(
      'create-room',
      { name: 'Room', pointsToWin: 17, gameMode: 'pro', comStrength: 'strong', ...sent },
      expect.any(Function),
    );
    await screen.unmount();
  });

  it('offers only the personalities the server sends, and none from a server without them', async () => {
    const screen = await renderProvider();
    await act(async () => {
      mockSocket.trigger('room-options', { comStrengths: ['strong'], comPersonalities: ['bold', 'from-a-later-release'] });
      await flushPromises();
    });
    expect(screen.latestGame.comPersonalities).toEqual(['bold']);
    await act(async () => {
      mockSocket.trigger('room-options', { comStrengths: ['strong'] });
      await flushPromises();
    });
    expect(screen.latestGame.comPersonalities).toEqual([]);
    await screen.unmount();
  });

  it('offers only the COM strengths the server sends with the room list', async () => {
    const screen = await renderProvider();
    expect(screen.latestGame.comStrengths).toEqual(['normal']);
    await act(async () => {
      mockSocket.trigger('room-options', { comStrengths: ['normal', 'strong'] });
      await flushPromises();
    });
    expect(screen.latestGame.comStrengths).toEqual(['normal', 'strong']);
    await act(async () => {
      mockSocket.trigger('room-options', { comStrengths: ['normal'] });
      await flushPromises();
    });
    expect(screen.latestGame.comStrengths).toEqual(['normal']);
    await screen.unmount();
  });

  it('remembers a server-rejected room restore before a room snapshot arrives', async () => {
    const screen = await renderProvider();

    await act(async () => {
      mockSocket.trigger('connect');
      await flushPromises();
    });
    await act(async () => {
      void screen.latestGame.resumeRoom('room-notification');
      await flushPromises();
    });
    expect(screen.latestGame.currentRoom).toBeNull();
    expect(screen.latestGame.game).toBeNull();
    expect(screen.latestGame.connectionStatus).toBe('resyncing');

    await act(async () => {
      mockSocket.trigger('back-to-lobby');
      await flushPromises();
    });
    expect(screen.latestGame.closedRoomId).toBe('room-notification');
    expect(screen.latestGame.connectionStatus).toBe('connected');
    await screen.unmount();
  });

  it('does not create or sound a result from a reconnect snapshot', async () => {
    const screen = await renderProvider();
    await act(async () => {
      mockSocket.trigger('game-state', createGameState());
      await flushPromises();
    });
    expect(screen.latestGame.gameResult).toBeNull();
    expect(mockPlaySoundEffect).not.toHaveBeenCalled();
    await screen.unmount();
  });

  it('plays the confirmed Negri sound only for the client that selected it', async () => {
    const screen = await renderProvider();
    const gameState = createGameState();

    await act(async () => {
      mockSocket.trigger('connect');
      mockSocket.trigger('game-state', gameState);
      await flushPromises();
    });
    mockPlaySoundEffect.mockClear();

    await act(async () => {
      mockSocket.trigger('play-setup-complete', {
        negriCard: 'H-4',
        startingSeatId: asSeatId('player-1'),
      });
      await flushPromises();
    });
    expect(mockPlaySoundEffect).not.toHaveBeenCalled();

    await act(async () => {
      screen.latestGame.selectNegri('H-4');
      mockSocket.trigger('play-setup-complete', {
        negriCard: 'H-4',
        startingSeatId: asSeatId('player-1'),
      });
      await flushPromises();
    });
    expect(mockPlaySoundEffect.mock.calls).toEqual([['negri']]);

    await act(async () => {
      mockSocket.trigger('play-setup-complete', {
        negriCard: 'H-4',
        startingSeatId: asSeatId('player-1'),
      });
      await flushPromises();
    });
    expect(mockPlaySoundEffect).toHaveBeenCalledTimes(1);

    await screen.unmount();
  });

  describe('pending hand card', () => {
    const startAtOwnTurn = async () => {
      const screen = await renderProvider();
      await act(async () => {
        mockSocket.trigger('connect');
        mockSocket.trigger('game-state', createGameState());
        await flushPromises();
      });
      return screen;
    };

    it('clears a pending card across match boundaries even when the next hand includes it', async () => {
      const screen = await renderProvider();
      try {
        await act(async () => {
          mockSocket.trigger('connect');
          mockSocket.trigger('game-state', { ...createGameState(), matchId: 'm1' });
          await flushPromises();
        });
        await act(async () => { screen.latestGame.playCard('S-3'); await flushPromises(); });
        expect(screen.latestGame.pendingHandCard).toBe('S-3');
        await act(async () => {
          mockSocket.trigger('game-state', { ...createGameState(), matchId: 'm2' });
          await flushPromises();
        });
        expect(screen.latestGame.pendingHandCard).toBeNull();
      } finally { await screen.unmount(); }
    });

    it('settles a pending card when hand-updated drops it', async () => {
      const screen = await startAtOwnTurn();

      await act(async () => {
        screen.latestGame.selectNegri('H-4');
        await flushPromises();
      });
      expect(screen.latestGame.pendingHandCard).toBe('H-4');

      await act(async () => {
        mockSocket.trigger('hand-updated', {
          roomId: 'other-room',
          seatId: asSeatId('player-1'),
          hand: ['S-3'],
        });
        await flushPromises();
      });
      expect(screen.latestGame.game?.ownHand).toEqual(['S-3', 'H-4']);
      expect(screen.latestGame.pendingHandCard).toBe('H-4');

      await act(async () => {
        mockSocket.trigger('hand-updated', {
          roomId: 'room-1',
          seatId: asSeatId('player-1'),
          hand: ['S-3'],
        });
        await flushPromises();
      });
      expect(screen.latestGame.game?.ownHand).toEqual(['S-3']);
      expect(screen.latestGame.pendingHandCard).toBeNull();

      await screen.unmount();
    });

    it('holds a played card until the server takes it out of the hand', async () => {
      const screen = await startAtOwnTurn();

      await act(async () => {
        screen.latestGame.playCard('S-3');
        await flushPromises();
      });
      expect(mockSocket.emit).toHaveBeenCalledWith('play-card', {
        roomId: 'room-1',
        card: 'S-3',
      });
      expect(screen.latestGame.pendingHandCard).toBe('S-3');

      // A players update that still holds the card keeps it pending.
      await act(async () => {
        mockSocket.trigger('update-players', createGameState().players);
        await flushPromises();
      });
      expect(screen.latestGame.pendingHandCard).toBe('S-3');

      await act(async () => {
        mockSocket.trigger('card-played', {
          seatId: asSeatId('player-1'),
          card: 'S-3',
          field: createGameState().currentField,
          players: [
            player({ handCount: 1 }),
            player({ seatId: asSeatId('player-2'), userId: 'user-2', team: 1, handCount: 0 }),
          ],
          nextSeatId: asSeatId('player-2'),
        });
        await flushPromises();
      });
      expect(screen.latestGame.pendingHandCard).toBeNull();

      await screen.unmount();
    });

    it('gives the card back when the server refuses the play', async () => {
      const screen = await startAtOwnTurn();

      await act(async () => {
        screen.latestGame.selectNegri('H-4');
        await flushPromises();
      });
      expect(screen.latestGame.pendingHandCard).toBe('H-4');

      await act(async () => {
        mockSocket.trigger('error-message', 'Card already played or invalid');
        await flushPromises();
      });
      expect(screen.latestGame.pendingHandCard).toBeNull();

      await screen.unmount();
    });

    it('gives the card back when the server answers neither way', async () => {
      const screen = await startAtOwnTurn();
      jest.useFakeTimers();
      try {
        await act(async () => {
          screen.latestGame.playCard('H-4');
          await flushPromises();
        });
        expect(screen.latestGame.pendingHandCard).toBe('H-4');

        await act(async () => {
          jest.advanceTimersByTime(PENDING_HAND_CARD_TIMEOUT_MS);
          await flushPromises();
        });
        expect(screen.latestGame.pendingHandCard).toBeNull();
      } finally {
        jest.useRealTimers();
      }

      await screen.unmount();
    });
  });

  it.each([
    // A pro declarer who forgets the Negri can be reported, so nothing reminds them.
    ['pro', null],
    ['normal', { key: 'game.negriPrompt' }],
  ] as const)(
    'shows the Negri prompt for a %s-mode Agari reveal only outside pro mode',
    async (gameMode, notice) => {
      const screen = await renderProvider();

      await act(async () => {
        mockSocket.trigger('connect');
        mockSocket.trigger('game-state', { ...createGameState(), gameMode });
        await flushPromises();
      });
      // The reveal comes seconds after the play phase starts, so the snapshot
      // has rendered by then.
      await act(async () => {
        mockSocket.trigger('reveal-agari', {
          roomId: 'room-1',
          agari: 'A♠',
          message: 'Select a card from your hand as Negri',
          seatId: asSeatId('player-1'),
        });
        await flushPromises();
      });

      expect(screen.latestGame.notice).toEqual(notice);

      await screen.unmount();
    },
  );

  it.each([
    ['a dealt four-jack hand', null, 1],
    ['four jacks completed by the agari', 'player-1', 0],
  ])('auto-reveals %s in normal mode (winner=%s)', async (_, winner, sent) => {
    const screen = await renderProvider();
    const state = createGameState();
    mockSocket.emit.mockClear();

    await act(async () => {
      mockSocket.trigger('connect');
      mockSocket.trigger('game-state', {
        ...state,
        gameMode: 'normal',
        gamePhase: 'blow',
        players: state.players.map((player) => ({
          ...player,
          hasRequiredBroken: player.seatId === 'player-1',
        })),
        blowState: {
          ...state.blowState,
          currentHighestDeclaration: winner
            ? {
                seatId: asSeatId(winner),
                trumpType: 'tra',
                numberOfPairs: 6,
                timestamp: 1,
              }
            : null,
        },
      });
      await flushPromises();
    });

    expect(
      mockSocket.emit.mock.calls.filter(
        ([event]: unknown[]) => event === 'reveal-broken-hand',
      ),
    ).toHaveLength(sent);

    await screen.unmount();
  });

  it('shows no Negri prompt when the agari completes four jacks', async () => {
    const screen = await renderProvider();
    const state = createGameState();

    await act(async () => {
      mockSocket.trigger('connect');
      mockSocket.trigger('game-state', {
        ...state,
        gameMode: 'normal',
        players: state.players.map((player) => ({
          ...player,
          hasRequiredBroken: player.seatId === 'player-1',
        })),
      });
      await flushPromises();
    });
    await act(async () => {
      mockSocket.trigger('reveal-agari', {
        roomId: 'room-1',
        agari: 'J♠',
        message: 'Select a card from your hand as Negri',
        seatId: asSeatId('player-1'),
      });
      await flushPromises();
    });

    expect(screen.latestGame.notice).toBeNull();

    await screen.unmount();
  });

  describe('the Negri prompt once the Negri is set aside', () => {
    const negriPrompt = { key: 'game.negriPrompt' };
    const reveal = {
      roomId: 'room-1',
      agari: 'A♠',
      message: 'Select a card from your hand as Negri',
      seatId: asSeatId('player-1'),
    };
    const setupComplete = {
      negriCard: 'H-4',
      negriSeatId: asSeatId('player-1'),
      startingSeatId: asSeatId('player-1'),
    };
    const trigger = (event: string, payload: unknown) =>
      act(async () => {
        mockSocket.trigger(event, payload);
        await flushPromises();
      });
    const startNormalGame = async () => {
      const screen = await renderProvider();
      await act(async () => {
        mockSocket.trigger('connect');
        await flushPromises();
      });
      await trigger('game-state', { ...createGameState(), gameMode: 'normal' });
      return screen;
    };

    it('goes, and a reveal that arrives late does not bring it back', async () => {
      const screen = await startNormalGame();
      await trigger('reveal-agari', reveal);
      expect(screen.latestGame.notice).toEqual(negriPrompt);

      await trigger('play-setup-complete', setupComplete);
      expect(screen.latestGame.notice).toBeNull();

      await trigger('reveal-agari', reveal);
      expect(screen.latestGame.notice).toBeNull();
      expect(screen.latestGame.game?.revealedAgari).toBeNull();

      await screen.unmount();
    });

    it('goes when a reconnect snapshot already has the Negri', async () => {
      const screen = await startNormalGame();
      await trigger('reveal-agari', reveal);
      await trigger('game-state', {
        ...createGameState(),
        gameMode: 'normal',
        negriCard: 'H-4',
        negriSeatId: asSeatId('player-1'),
      });
      expect(screen.latestGame.notice).toBeNull();

      await screen.unmount();
    });

    it('leaves another notice alone', async () => {
      const screen = await startNormalGame();
      await trigger('broken', { ...createGameState(), nextSeatId: asSeatId('player-1') });
      const { notice } = screen.latestGame;
      expect(notice).toEqual({ key: 'game.redealHand' });

      await trigger('play-setup-complete', setupComplete);
      expect(screen.latestGame.notice).toEqual(notice);

      await screen.unmount();
    });
  });

  it('ignores an Agari reveal for another room', async () => {
    const screen = await renderProvider();

    await act(async () => {
      mockSocket.trigger('connect');
      mockSocket.trigger('game-state', {
        ...createGameState(),
        gameMode: 'normal',
      });
      await flushPromises();
    });
    await act(async () => {
      mockSocket.trigger('reveal-agari', {
        roomId: 'other-room',
        agari: 'A♠',
        message: 'Select a card from your hand as Negri',
        seatId: asSeatId('player-1'),
      });
      await flushPromises();
    });

    expect(screen.latestGame.notice).toBeNull();

    await screen.unmount();
  });

  it('asks the server for a chombo scenario in development builds', async () => {
    const screen = await renderProvider();

    await act(async () => {
      mockSocket.trigger('connect');
      mockSocket.trigger('game-state', createGameState());
      await flushPromises();
    });

    expect(screen.latestGame.setupChomboScenario).toBeDefined();
    await act(async () => {
      screen.latestGame.setupChomboScenario?.('four-jack');
      await flushPromises();
    });

    expect(mockSocket.emit).toHaveBeenCalledWith('dev-chombo-scenario', {
      roomId: 'room-1',
      violationType: 'four-jack',
    });

    await screen.unmount();
  });

  it('clears a pending Negri sound when a snapshot restores the game', async () => {
    const screen = await renderProvider();
    const gameState = createGameState();

    await act(async () => {
      mockSocket.trigger('connect');
      mockSocket.trigger('game-state', gameState);
      screen.latestGame.selectNegri('H-4');
      mockSocket.trigger('game-state', gameState);
      mockSocket.trigger('play-setup-complete', {
        negriCard: 'H-4',
        startingSeatId: asSeatId('player-1'),
      });
      await flushPromises();
    });

    expect(mockPlaySoundEffect).not.toHaveBeenCalled();
    await screen.unmount();
  });

  it('通知と再接続スナップショットで同じチョンボ確認待ちを表示する', async () => {
    const screen = await renderProvider();
    try {
      const base = createGameState();
      const scores = { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } };
      const settlement = { roundNumber: 1, kind: 'chombo-correct' as const, awardedTeam: 1 as const, pointsAwarded: 5, scorePending: true };
      await act(async () => {
        mockSocket.trigger('connect'); mockSocket.trigger('game-state', base);
        mockSocket.trigger('chombo-resolved', { violatorSeatId: base.players[0].seatId, reporterSeatId: base.players[1].seatId, violationType: 'wrong-suit', isCorrect: true, awardedTeam: 1, scores, scorePending: true });
        mockSocket.trigger('round-results', { scores, settlement });
        mockSocket.trigger('update-phase', { phase: 'round-end', scores, winner: null, currentTrump: null });
        await flushPromises();
      });
      expect(screen.latestGame.game?.teamScores).toEqual(scores);
      expect(screen.latestGame.game?.roundSettlement).toEqual(settlement);
      expect(screen.latestGame.notice).toBeNull();
      await act(async () => {
        mockSocket.trigger('game-state', { ...base, gamePhase: 'round-end', teamScores: scores, roundSettlement: settlement, gameOver: null });
        await flushPromises();
      });
      expect(screen.latestGame.game?.roundSettlement).toEqual(settlement);
      expect(screen.latestGame.game?.teamScores).toEqual(scores);
      expect(screen.latestGame.gameResult).toBeNull();
    } finally { await screen.unmount(); }
  });

  it.each([
    ['normal', 'host'], ['normal', 'player'], ['normal', 'spectator'],
    ['pro', 'host'], ['pro', 'player'], ['pro', 'spectator'],
  ] as const)('restores %s round-end for %s and clears it on next-round sync', async (gameMode, role) => {
    const screen = await renderProvider();
    try {
      const base = createGameState();
      const scores = { 0: { play: 0, total: 0 }, 1: { play: 3, total: 3 } };
      const settlement = {
        roundNumber: 1, kind: 'play' as const, declaringTeam: 0 as const,
        declaredPairs: 6, playedFieldsWon: 3, awardedUnplayedFields: 0,
        wonFields: 3, calculatedPoints: -3, awardedTeam: 1 as const, pointsAwarded: 3,
      };
      const waiting: GameStatePayload = {
        ...base, matchId: 'round-match', gameMode, gamePhase: 'round-end',
        youSeatId: role === 'spectator' ? null : base.youSeatId,
        isSpectator: role === 'spectator',
        hostSeatId: asSeatId(role === 'host' ? 'player-1' : 'player-2'),
        teamScores: scores, roundSettlement: settlement,
        currentTurnSeatId: null, gameOver: null,
        players: base.players.map((p) => ({ ...p, handCount: 0 })),
      };
      await act(async () => {
        mockSocket.trigger('connect'); mockSocket.trigger('game-state', waiting);
        await flushPromises();
      });
      await act(async () => { mockSocket.trigger('game-state', waiting); await flushPromises(); });
      expect(screen.latestGame.game?.gamePhase).toBe('round-end');
      expect(screen.latestGame.game?.roundSettlement).toEqual(settlement);
      expect(screen.latestGame.game?.teamScores).toEqual(scores);
      expect(screen.latestGame.gameResult).toBeNull();
      expect(screen.latestGame.isHost).toBe(role === 'host');
      if (role === 'host') {
        await act(async () => {
          screen.latestGame.confirmRoundResults();
          screen.latestGame.confirmRoundResults();
          await flushPromises();
        });
        expect(mockSocket.timeout().emit.mock.calls.filter(([event]) => event === 'confirm-round-results')).toHaveLength(1);
        expect(mockSocket.timeout().emit).toHaveBeenCalledWith('confirm-round-results', { roomId: 'room-1' }, expect.any(Function));
      }
      // 次ラウンドの通知を受け取らず、保存した状態だけで復帰する。
      await act(async () => {
        mockSocket.trigger('game-state', {
          ...waiting, gamePhase: 'blow', roundSettlement: null,
          teamScores: scores,
          currentTurnSeatId: asSeatId('player-2'),
          players: base.players.map((p) => ({ ...p, handCount: 2 })),
          yourHand: ['A♠', 'K♥'],
        });
        await flushPromises();
      });
      expect(screen.latestGame.game?.gamePhase).toBe('blow');
      expect(screen.latestGame.game?.roundSettlement).toBeNull();
      expect(screen.latestGame.game?.teamScores[1].total).toBe(3);
      expect(screen.latestGame.gameResult).toBeNull();
      expect(screen.latestGame.firstTurnReveal).toBeNull();
    } finally { await screen.unmount(); }
  });

  it('restores a persisted spectator without attempting to claim a player seat', async () => {
    mockStoredRoomId = 'room-1';
    mockStoredIsSpectator = true;
    const screen = await renderProvider();
    try {
      const options = jest.mocked(io).mock.calls.at(-1)?.[1];
      const authorize = options?.auth;
      if (typeof authorize !== 'function') throw new Error('socket auth callback missing');
      const auth = await new Promise<object>((resolve) => authorize(resolve));
      expect(auth).toMatchObject({
        roomId: '',
        clientProtocol: GAME_PROTOCOL_VERSION,
      });
      await act(async () => { mockSocket.trigger('connect'); await flushPromises(); });
      expect(mockSocket.timeout().emit).toHaveBeenCalledWith('watch-room', { roomId: 'room-1' }, expect.any(Function));
      expect(mockSocket.emit.mock.calls.some(([event]) => event === 'sync-game-state')).toBe(false);
      await act(async () => {
        mockSocket.trigger('game-state', { ...createGameState(), youSeatId: null, isSpectator: true });
        await flushPromises();
      });
      expect(screen.latestGame.game?.isSpectator).toBe(true);
      expect(screen.latestGame.game?.youSeatId).toBeNull();
      expect(screen.latestGame.connectionStatus).toBe('connected');
      expect(mockStoredIsSpectator).toBe(true);
    } finally { await screen.unmount(); }
  });

  it('coalesces duplicate foreground resync triggers into one server sync', async () => {
    const screen = await renderProvider();

    await act(async () => {
      mockSocket.trigger('connect');
      await flushPromises();
    });
    mockSocket.emit.mockClear();

    mockStoredRoomId = 'room-1';
    await act(async () => {
      mockAppStateHandlers.forEach((handler) => handler('active'));
      mockAppStateHandlers.forEach((handler) => handler('active'));
      await flushPromises();
    });

    expect(
      mockSocket.emit.mock.calls.filter(([event]) => event === 'sync-game-state'),
    ).toEqual([['sync-game-state', { roomId: 'room-1' }]]);
    expect(screen.latestGame.connectionStatus).toBe('resyncing');

    await act(async () => {
      mockSocket.trigger('game-state', createGameState());
      await flushPromises();
    });
    expect(screen.latestGame.connectionStatus).toBe('connected');

    await screen.unmount();
  });

  it('resumes an explicitly requested room without stored recovery state', async () => {
    const screen = await renderProvider();

    await act(async () => {
      mockSocket.trigger('connect');
      await flushPromises();
    });
    mockSocket.emit.mockClear();

    let resumePromise: Promise<void> | undefined;
    await act(async () => {
      resumePromise = screen.latestGame.resumeRoom('room-notification');
      await flushPromises();
    });

    expect(mockRoomStorage.set).toHaveBeenCalledWith('room-notification');
    expect(
      mockSocket.emit.mock.calls.filter(([event]) => event === 'sync-game-state'),
    ).toEqual([['sync-game-state', { roomId: 'room-notification' }]]);
    expect(screen.latestGame.connectionStatus).toBe('resyncing');

    await act(async () => {
      mockSocket.trigger('game-state', {
        ...createGameState(),
        roomId: 'room-notification',
      });
      await resumePromise;
      await flushPromises();
    });
    expect(screen.latestGame.connectionStatus).toBe('connected');

    await screen.unmount();
  });

  it('blocks room and play actions while an authoritative resync is pending', async () => {
    const screen = await renderProvider();

    mockStoredRoomId = 'room-1';
    await act(async () => {
      mockSocket.trigger('connect');
      await flushPromises();
      mockSocket.trigger('room-sync', {
        room: createRoom(),
        players: createGameState().players,
      });
      mockSocket.trigger('game-state', createGameState());
      await flushPromises();
    });
    expect(screen.latestGame.connectionStatus).toBe('connected');

    mockSocket.emit.mockClear();
    mockSocket.timeout.mockClear();

    await act(async () => {
      mockAppStateHandlers.forEach((handler) => handler('active'));
      await flushPromises();
    });
    expect(screen.latestGame.connectionStatus).toBe('resyncing');

    act(() => {
      screen.latestGame.startGame();
      screen.latestGame.playCard('S-3');
    });

    expect(mockSocket.timeout).not.toHaveBeenCalled();
    expect(
      mockSocket.emit.mock.calls.some(([event]) => event === 'play-card'),
    ).toBe(false);

    await screen.unmount();
  });

  it('unblocks room actions when a resync gets no reply', async () => {
    jest.useFakeTimers();
    try {
      const screen = await renderProvider();

      mockStoredRoomId = 'room-1';
      await act(async () => {
        mockSocket.trigger('connect');
        await flushPromises();
      });
      expect(screen.latestGame.connectionStatus).toBe('resyncing');

      await act(async () => {
        jest.advanceTimersByTime(10000);
        await flushPromises();
      });

      expect(screen.latestGame.connectionStatus).toBe('connected');
      expect(screen.latestGame.error).toEqual({
        key: 'game.resyncIncomplete',
      });

      await screen.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('forgets the room when the game result is closed', async () => {
    const screen = await renderProvider();

    mockStoredRoomId = 'room-1';
    await act(async () => {
      mockSocket.trigger('connect');
      await flushPromises();
      mockSocket.trigger('room-sync', {
        room: createRoom(),
        players: createGameState().players,
      });
      mockSocket.trigger('game-state', createGameState());
      await flushPromises();
    });
    expect(screen.latestGame.currentRoom?.id).toBe('room-1');

    await act(async () => {
      screen.latestGame.closeGameResult();
      await flushPromises();
    });

    expect(screen.latestGame.currentRoom).toBeNull();
    expect(screen.latestGame.game).toBeNull();
    expect(screen.latestGame.gameResult).toBeNull();
    expect(mockRoomStorage.clear).toHaveBeenCalled();

    await screen.unmount();
  });

  it('keeps local room recovery when leave acknowledgement fails', async () => {
    const screen = await renderProvider();

    mockStoredRoomId = 'room-1';
    await act(async () => {
      mockSocket.trigger('connect');
      await flushPromises();
      mockSocket.trigger('room-sync', {
        room: createRoom(),
        players: createGameState().players,
      });
      mockSocket.trigger('game-state', createGameState());
      await flushPromises();
    });

    mockAckResponses.set('leave-room', {
      success: false,
      error: 'still joined on server',
    });
    mockRoomStorage.clear.mockClear();

    let didLeave = true;
    await act(async () => {
      didLeave = await screen.latestGame.leaveRoom();
      await flushPromises();
    });

    expect(didLeave).toBe(false);
    expect(mockRoomStorage.clear).not.toHaveBeenCalled();
    expect(screen.latestGame.game?.roomId).toBe('room-1');
    expect(screen.latestGame.error).toBe('still joined on server');

    await screen.unmount();
  });

  it('keeps the seat identity after a player is replaced with COM', async () => {
    const screen = await renderProvider();
    const comPlayer = player({
      seatId: asSeatId('player-2'),
      userId: undefined,
      name: 'COM 2',
      team: 1,
      handCount: 0,
      isCOM: true,
    });

    await act(async () => {
      mockSocket.trigger('connect');
      mockSocket.trigger('room-sync', {
        room: createRoom(),
        players: createGameState().players,
      });
      mockSocket.trigger('game-state', createGameState());
      mockSocket.trigger('update-players', [player(), comPlayer]);
      mockSocket.trigger('field-updated', {
        cards: ['J♠'],
        playedBySeatIds: [asSeatId('player-2')],
        baseCard: 'J♠',
        dealerSeatId: asSeatId('player-2'),
        isComplete: false,
      });
      await flushPromises();
    });

    expect(screen.latestGame.game?.players).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          seatId: 'player-2',
          isCOM: true,
        }),
      ]),
    );
    expect(screen.latestGame.game?.currentField?.playedBySeatIds).toEqual([
      'player-2',
    ]);

    await screen.unmount();
  });

  it('applies COM replacement to PlayerInfo before the next roster snapshot', async () => {
    const screen = await renderProvider();
    const gameState = createGameState();
    gameState.players[1] = player({
      seatId: asSeatId('player-2'),
      socketId: '',
      userId: 'user-2',
      name: 'Disconnected player',
      team: 1,
      handCount: 0,
    });

    await act(async () => {
      mockSocket.trigger('game-state', gameState);
      mockSocket.trigger('player-converted-to-com', {
        seatId: asSeatId('player-2'),
        playerName: 'COM 2',
      });
      await flushPromises();
    });

    expect(screen.latestGame.game?.players).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          seatId: 'player-2',
          name: 'Disconnected player',
          userId: undefined,
          isCOM: true,
          isAuthenticated: false,
        }),
      ]),
    );
    expect(screen.latestGame.game?.disconnectedSeatIds).not.toContain(
      'player-2',
    );

    await screen.unmount();
  });

  it('clears stale disconnected UI when room sync restores the same seat', async () => {
    const screen = await renderProvider();
    const disconnectedState = createGameState();
    disconnectedState.players[1] = player({
      seatId: asSeatId('player-2'),
      socketId: '',
      userId: 'user-2',
      name: 'Before reconnect',
      team: 1,
      handCount: 0,
    });

    await act(async () => {
      mockSocket.trigger('game-state', disconnectedState);
      await flushPromises();
    });
    expect(screen.latestGame.game?.disconnectedSeatIds).toContain('player-2');

    const reconnectedPlayer = player({
      seatId: asSeatId('player-2'),
      socketId: 'socket-reconnected',
      userId: 'user-2',
      name: 'After reconnect',
      team: 1,
      handCount: 0,
      isAuthenticated: true,
    });

    await act(async () => {
      mockSocket.trigger('room-sync', {
        room: createRoom(),
        players: [player(), reconnectedPlayer],
      });
      await flushPromises();
    });

    expect(screen.latestGame.game?.disconnectedSeatIds).not.toContain(
      'player-2',
    );
    expect(screen.latestGame.game?.players).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          seatId: 'player-2',
          socketId: 'socket-reconnected',
          name: 'After reconnect',
          isAuthenticated: true,
        }),
      ]),
    );

    await screen.unmount();
  });
});
