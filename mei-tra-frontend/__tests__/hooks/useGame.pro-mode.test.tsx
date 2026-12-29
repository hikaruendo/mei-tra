import { act, renderHook } from '@testing-library/react';
import type { GameStatePayload } from '@contracts/game';
import { asSeatId } from '@contracts/ids';
import { PENDING_HAND_CARD_TIMEOUT_MS } from '@meitra/game-client/pending-hand-card';
import { useGame } from '@/hooks/useGame';

const mockHandlers = new Map<string, (payload: unknown) => void>();
const mockSocket = {
  id: 'viewer-socket',
  connected: true,
  on: jest.fn((event: string, handler: (payload: unknown) => void) => {
    mockHandlers.set(event, handler);
  }),
  off: jest.fn((event: string) => mockHandlers.delete(event)),
  emit: jest.fn(),
  timeout: jest.fn(),
};
const mockSound = jest.fn();
const mockTranslate = (key: string, values?: Record<string, unknown>) =>
  values ? `${key}:${Object.values(values).join(',')}` : key;
jest.mock('@/hooks/useSocket', () => ({
  useSocket: () => ({ socket: mockSocket, isConnected: true, isConnecting: false }),
}));
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'viewer' } }) }));
jest.mock('@/hooks/useSoundEffects', () => ({ useSoundEffects: () => mockSound }));
jest.mock('next-intl', () => ({ useTranslations: () => mockTranslate }));

const snapshot = (isSpectator: boolean): GameStatePayload => ({
  roomId: 'pro-room',
  gameMode: 'pro',
  players: [
    { seatId: asSeatId('viewer'), name: 'Viewer', team: 0, handCount: 1 },
    { seatId: asSeatId('opponent'), name: 'Opponent', team: 1, handCount: 0 },
  ] as GameStatePayload['players'],
  yourHand: isSpectator ? undefined : ['5♣'],
  gamePhase: 'play',
  currentField: null,
  currentTurnSeatId: asSeatId('opponent'),
  blowState: {
    currentTrump: 'club', currentHighestDeclaration: null,
    declarations: [], actionHistory: [], lastPasserSeatId: null,
    isRoundCancelled: false, currentBlowIndex: 0,
  },
  teamScores: { 0: { play: 0, total: 0 }, 1: { play: 5, total: 5 } },
  youSeatId: isSpectator ? null : asSeatId('viewer'),
  isSpectator,
  negriCard: '7♣',
  negriSeatId: asSeatId('viewer'),
  revealedHands: { [asSeatId('opponent')]: ['A♠', 'K♠'] },
  openDeclared: true,
  openResolved: false,
  fields: [],
  hostSeatId: asSeatId('viewer'),
  pointsToWin: 12,
});

describe('useGame pro-mode reconnect', () => {
  beforeEach(() => { mockHandlers.clear(); sessionStorage.clear(); });

  it.each([false, true])('restores revealed hands for spectator=%s', (isSpectator) => {
    const { result } = renderHook(() => useGame());
    const state = snapshot(isSpectator);
    act(() => mockHandlers.get('game-state')?.(state));

    expect(result.current.gameMode).toBe('pro');
    expect(result.current.openDeclared).toBe(true);
    expect(result.current.openResolved).toBe(false);
    expect(result.current.revealedHands).toEqual(state.revealedHands);
    expect(result.current.negriSeatId).toBe('viewer');
    expect(result.current.teamScores?.[1].total).toBe(5);
  });

  it.each([
    ['a free COM seat', [null, 'other'], true],
    ['their own held seat', ['viewer'], true],
    ['only seats held for others', ['other'], false],
    ['a server that does not send the owners', undefined, false],
  ])('lets a spectator join with %s', (_name, joinSeatOwnerIds, joinable) => {
    const { result } = renderHook(() => useGame());
    act(() => mockHandlers.get('game-state')?.({ ...snapshot(true), joinSeatOwnerIds }));
    expect(Boolean(result.current.joinWatchedGame)).toBe(joinable);
  });

  it('keeps a spectator watching when the join fails, and seats them when it succeeds', () => {
    const emit = jest.fn();
    mockSocket.timeout.mockReturnValue({ emit });
    const { result } = renderHook(() => useGame());
    act(() => mockHandlers.get('game-state')?.({ ...snapshot(true), joinSeatOwnerIds: [null] }));

    act(() => result.current.joinWatchedGame?.());
    expect(emit).toHaveBeenCalledWith('join-room', { roomId: 'pro-room' }, expect.any(Function));
    expect(result.current.isJoiningGame).toBe(true);
    act(() => emit.mock.calls[0][2](null, { success: false }));
    expect(result.current.isJoiningGame).toBe(false);
    expect(result.current.isSpectator).toBe(true);
    expect(sessionStorage.getItem('roomId')).toBeNull();

    act(() => result.current.joinWatchedGame?.());
    act(() => emit.mock.calls[1][2](new Error('timeout')));
    expect(result.current.notification?.type).toBe('error');
    // The seat can still arrive after the acknowledgement timed out.
    act(() => {
      mockHandlers.get('game-player-joined')?.({
        seatId: 'seat-1',
        roomId: 'pro-room',
        isHost: false,
        roomStatus: 'playing',
        isSelf: true,
      });
      mockHandlers.get('game-state')?.(snapshot(false));
    });
    expect(result.current.joinWatchedGame).toBeUndefined();
    expect(result.current.isSpectator).toBe(false);
    expect(sessionStorage.getItem('roomId')).toBe('pro-room');
  });

  it('clears the previous public hand when the next snapshot has no reveal', () => {
    const { result } = renderHook(() => useGame());
    act(() => mockHandlers.get('game-state')?.(snapshot(false)));
    act(() => mockHandlers.get('game-state')?.({
      ...snapshot(false), gameMode: 'normal', revealedHands: undefined,
      openDeclared: false, openResolved: false,
    }));

    expect(result.current.gameMode).toBe('normal');
    expect(result.current.revealedHands).toEqual({});
    expect(result.current.openDeclared).toBe(false);
  });
});

describe('useGame joining a game in progress', () => {
  beforeEach(() => { mockHandlers.clear(); sessionStorage.clear(); });

  it("shows the app's own words, not the server's English", () => {
    const { result } = renderHook(() => useGame());
    act(() => mockHandlers.get('game-resumed')?.({ message: 'Joined active game.' }));

    expect(result.current.notification).toMatchObject({
      message: 'joinedActiveGame', type: 'success',
    });
  });
});

describe('useGame Negri prompt', () => {
  beforeEach(() => { mockHandlers.clear(); sessionStorage.clear(); });
  const beforeNegri = { ...snapshot(false), negriCard: null, negriSeatId: null };

  it.each([
    // A pro declarer who forgets the Negri can be reported, so nothing reminds them.
    ['pro', undefined],
    ['normal', 'negriPrompt'],
  ] as const)('shows the Negri prompt for a %s-mode Agari reveal only outside pro mode', (gameMode, message) => {
    const { result } = renderHook(() => useGame());
    act(() => mockHandlers.get('game-state')?.({ ...beforeNegri, gameMode }));
    act(() => mockHandlers.get('reveal-agari')?.({
      roomId: 'pro-room',
      agari: 'A♠',
      message: 'Select a card from your hand as Negri',
      seatId: asSeatId('viewer'),
    }));

    expect(result.current.notification?.message).toBe(message);
  });

  it('shows no Negri prompt when the agari completes four jacks', () => {
    const { result } = renderHook(() => useGame());
    act(() => mockHandlers.get('game-state')?.({
      ...beforeNegri,
      gameMode: 'normal',
      players: beforeNegri.players.map((player) => ({ ...player, hasRequiredBroken: player.seatId === 'viewer' })),
    }));
    act(() => mockHandlers.get('reveal-agari')?.({
      roomId: 'pro-room',
      agari: 'J♠',
      message: 'Select a card from your hand as Negri',
      seatId: asSeatId('viewer'),
    }));

    expect(result.current.revealedAgari).toBe('J♠');
    expect(result.current.notification).toBeNull();
  });

  it('drops the prompt once the Negri is set aside, and ignores a later reveal', () => {
    const { result } = renderHook(() => useGame());
    const reveal = {
      roomId: 'pro-room',
      agari: 'A♠',
      message: 'Select a card from your hand as Negri',
      seatId: asSeatId('viewer'),
    };
    act(() => mockHandlers.get('game-state')?.({ ...beforeNegri, gameMode: 'normal' }));
    act(() => mockHandlers.get('reveal-agari')?.(reveal));
    expect(result.current.notification?.message).toBe('negriPrompt');

    act(() => mockHandlers.get('play-setup-complete')?.({
      negriCard: '5♣',
      negriSeatId: asSeatId('viewer'),
      startingSeatId: asSeatId('viewer'),
    }));
    expect(result.current.notification).toBeNull();

    act(() => mockHandlers.get('reveal-agari')?.(reveal));
    expect(result.current.notification).toBeNull();
    expect(result.current.revealedAgari).toBeNull();
  });

  it('ignores an Agari reveal for another room', () => {
    const { result } = renderHook(() => useGame());
    act(() => mockHandlers.get('game-state')?.({ ...beforeNegri, gameMode: 'normal' }));
    act(() => mockHandlers.get('reveal-agari')?.({
      roomId: 'other-room',
      agari: 'A♠',
      message: 'Select a card from your hand as Negri',
      seatId: asSeatId('viewer'),
    }));

    expect(result.current.notification).toBeNull();
  });
});

describe('useGame pending hand card', () => {
  beforeEach(() => {
    mockHandlers.clear();
    sessionStorage.clear();
    mockSocket.emit.mockClear();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const viewerTurn = (): GameStatePayload => ({
    ...snapshot(false),
    players: [
      { seatId: asSeatId('viewer'), name: 'Viewer', team: 0, handCount: 2 },
      { seatId: asSeatId('opponent'), name: 'Opponent', team: 1, handCount: 1 },
    ] as GameStatePayload['players'],
    yourHand: ['5♣', 'A♠'],
    currentTurnSeatId: asSeatId('viewer'),
  });

  const renderAtViewerTurn = () => {
    const hook = renderHook(() => useGame());
    act(() => mockHandlers.get('game-state')?.(viewerTurn()));
    return hook;
  };

  it('sends only once before a render or while waiting, and allows retry after rejection', () => {
    const { result } = renderAtViewerTurn();
    mockSocket.emit.mockClear();
    act(() => {
      result.current.gameActions?.playCard('5♣');
      result.current.gameActions?.playCard('A♠');
    });
    act(() => result.current.gameActions?.playCard('A♠'));
    expect(mockSocket.emit.mock.calls.filter(([event]) => event === 'play-card')).toHaveLength(1);
    act(() => mockHandlers.get('error-message')?.('Rejected'));
    act(() => result.current.gameActions?.playCard('A♠'));
    expect(mockSocket.emit.mock.calls.filter(([event]) => event === 'play-card')).toHaveLength(2);
  });

  it('holds a played card until the server takes it out of the hand', () => {
    const { result } = renderAtViewerTurn();

    act(() => result.current.gameActions?.playCard('5♣'));
    expect(mockSocket.emit).toHaveBeenCalledWith('play-card', { roomId: 'pro-room', card: '5♣' });
    expect(result.current.pendingHandCard).toBe('5♣');

    act(() => mockHandlers.get('card-played')?.({
      seatId: asSeatId('viewer'),
      card: '5♣',
      field: {
        cards: ['5♣'],
        playedBySeatIds: [asSeatId('viewer')],
        baseCard: '5♣',
        dealerSeatId: asSeatId('viewer'),
        isComplete: false,
      },
      players: [
        { seatId: asSeatId('viewer'), name: 'Viewer', team: 0, handCount: 1 },
        { seatId: asSeatId('opponent'), name: 'Opponent', team: 1, handCount: 1 },
      ],
      nextSeatId: asSeatId('opponent'),
    }));
    expect(result.current.pendingHandCard).toBeNull();
    expect(result.current.ownHand).toEqual(['A♠']);
  });

  it('takes the hand from hand-updated and ignores one for another room', () => {
    const { result } = renderAtViewerTurn();

    act(() => mockHandlers.get('hand-updated')?.({
      roomId: 'other-room',
      seatId: asSeatId('viewer'),
      hand: ['Q♦'],
    }));
    expect(result.current.ownHand).toEqual(['5♣', 'A♠']);

    act(() => mockHandlers.get('hand-updated')?.({
      roomId: 'pro-room',
      seatId: asSeatId('viewer'),
      hand: ['A♠', 'J♣'],
    }));
    expect(result.current.ownHand).toEqual(['A♠', 'J♣']);
  });

  it('gives the card back when the server refuses the play', () => {
    const { result } = renderAtViewerTurn();

    act(() => result.current.gameActions?.playCard('5♣'));
    act(() => mockHandlers.get('error-message')?.('Card already played or invalid'));

    expect(result.current.pendingHandCard).toBeNull();
  });

  it('gives the card back when the server answers neither way', () => {
    jest.useFakeTimers();
    const { result } = renderAtViewerTurn();

    act(() => result.current.gameActions?.selectNegri('A♠'));
    expect(result.current.pendingHandCard).toBe('A♠');

    act(() => jest.advanceTimersByTime(PENDING_HAND_CARD_TIMEOUT_MS));
    expect(result.current.pendingHandCard).toBeNull();
  });
});

describe('useGame open result', () => {
  beforeEach(() => { mockHandlers.clear(); sessionStorage.clear(); });

  it('names the team that scored when an open fails', () => {
    const { result } = renderHook(() => useGame());
    act(() => mockHandlers.get('game-state')?.(snapshot(false)));
    act(() => mockHandlers.get('open-declared')?.({
      declarerSeatId: asSeatId('viewer'),
      hand: ['5♣'],
      valid: false,
      awardedTeam: 1,
    }));

    expect(result.current.notification).toMatchObject({
      message: 'openInvalid:teamBlack',
      type: 'error',
    });
  });
});


describe('useGame rematch', () => {
  beforeEach(() => {
    mockHandlers.clear();
    sessionStorage.clear();
    mockSocket.emit.mockClear();
    mockSocket.timeout.mockReturnValue(mockSocket);
  });

  it('restores progress received during the first-turn reveal without hiding the turn', () => {
    const { result } = renderHook(() => useGame());
    const active = snapshot(false);
    act(() => mockHandlers.get('game-state')?.(active));
    act(() => mockHandlers.get('game-started')?.({
      roomId: active.roomId, players: active.players, pointsToWin: 5,
      currentTurnSeatId: active.players[0].seatId,
    }));
    expect(result.current.firstTurnReveal).not.toBeNull();
    act(() => mockHandlers.get('game-state')?.({ ...active, gamePhase: 'blow', currentTurnSeatId: active.players[0].seatId }));
    expect(result.current.firstTurnReveal).not.toBeNull();
    act(() => mockHandlers.get('game-state')?.(active));
    expect(result.current.firstTurnReveal).toBeNull();
    expect(result.current.whoseTurn).toBe(active.currentTurnSeatId);
  });

  it.each(['normal', 'pro'] as const)('restores a %s rematch without game-started', (gameMode) => {
    const { result } = renderHook(() => useGame());
    const active = { ...snapshot(false), gameMode };
    const outcome = {
      winner: 'Team 1', winningTeam: 1 as const,
      finalScores: { 0: { play: 0, total: 0 }, 1: { play: 5, total: 5 } },
    };
    act(() => mockHandlers.get('game-state')?.(active));
    act(() => mockHandlers.get('game-over')?.(outcome));
    const firstToken = result.current.gameResult?.token;
    act(() => mockHandlers.get('game-state')?.({ ...active, gameOver: null }));
    expect(result.current.gameResult).toBeNull();
    expect(result.current.gameStarted).toBe(true);
    act(() => mockHandlers.get('game-over')?.(outcome));
    expect(result.current.gameResult?.token).toBeGreaterThan(firstToken!);
  });

  it.each([false, true])('distinguishes identical final scores by match identity (spectator=%s)', (isSpectator) => {
    const { result } = renderHook(() => useGame());
    const outcome = {
      winner: 'Team 1', winningTeam: 1 as const,
      finalScores: { 0: { play: 0, total: 0 }, 1: { play: 5, total: 5 } },
    };
    const finalState = { ...snapshot(isSpectator), matchId: 'match-1', gameOver: outcome };
    act(() => mockHandlers.get('game-state')?.(finalState));
    const firstToken = result.current.gameResult?.token;
    act(() => mockHandlers.get('game-state')?.(finalState));
    expect(result.current.gameResult?.token).toBe(firstToken);
    act(() => mockHandlers.get('game-state')?.({ ...finalState, matchId: 'match-2' }));
    const nextToken = result.current.gameResult?.token;
    expect(nextToken).toBeGreaterThan(firstToken!);
    act(() => mockHandlers.get('game-over')?.({ ...outcome, matchId: 'match-1' }));
    expect(result.current.gameResult?.token).toBe(nextToken);
    act(() => mockHandlers.get('game-over')?.({ ...outcome, matchId: 'match-2' }));
    expect(result.current.gameResult?.token).toBe(nextToken);
  });

  it('returns to the same lobby on preparation and keeps the seat and host', () => {
    const { result } = renderHook(() => useGame());
    const active = snapshot(false);
    act(() => mockHandlers.get('game-state')?.(active));
    act(() => mockHandlers.get('game-over')?.({ winningTeam: 1, finalScores: active.teamScores }));
    act(() => mockHandlers.get('room-sync')?.({
      room: { id: active.roomId, hostSeatId: active.hostSeatId, status: 'waiting', name: 'Rematch', players: active.players, settings: { maxPlayers: 4, pointsToWin: 12 } },
      players: active.players,
    }));
    expect(result.current.gameResult).toBeNull();
    expect(result.current.gameStarted).toBe(false);
    expect(result.current.currentRoomId).toBe(active.roomId);
    expect(result.current.currentSeatId).toBe('viewer');
    expect(result.current.isHost).toBe(true);
  });

  it('restores the waiting lobby after missing both completion and preparation events', () => {
    const { result } = renderHook(() => useGame());
    const active = { ...snapshot(false), matchId: 'match-1' };
    act(() => mockHandlers.get('game-state')?.(active));
    act(() => mockHandlers.get('room-sync')?.({
      latestMatchId: 'match-1',
      room: { id: active.roomId, hostSeatId: active.hostSeatId, status: 'waiting', name: 'Rematch', players: active.players, settings: { maxPlayers: 4, pointsToWin: 12 } },
      players: active.players,
    }));
    expect(result.current.gameStarted).toBe(false);
    expect(result.current.gamePhase).toBeNull();
    expect(result.current.currentRoomId).toBe(active.roomId);
    act(() => mockHandlers.get('game-over')?.({ winningTeam: 1, finalScores: active.teamScores, matchId: 'match-1' }));
    expect(result.current.gameResult).toBeNull();
  });

  it('ignores a waiting-room update from the previous match', () => {
    const { result } = renderHook(() => useGame());
    const active = { ...snapshot(false), matchId: 'match-2' };
    act(() => mockHandlers.get('game-state')?.(active));
    act(() => mockHandlers.get('room-sync')?.({
      latestMatchId: 'match-1',
      room: { id: active.roomId, hostSeatId: active.hostSeatId, status: 'waiting', name: 'Rematch', players: [], settings: { maxPlayers: 4, pointsToWin: 12 } },
      players: [],
    }));
    expect(result.current.gameStarted).toBe(true);
    expect(result.current.gamePhase).toBe('play');
    expect(result.current.players).toHaveLength(active.players.length);
  });

  it.each([{ reason: 'rematch-preparation' }, { code: 'sessionInvalid' }])('clears a spectator result on lobby recovery %j', payload => {
    const { result } = renderHook(() => useGame());
    const active = snapshot(true);
    act(() => mockHandlers.get('game-state')?.(active));
    act(() => mockHandlers.get('game-over')?.({ winningTeam: 1, finalScores: active.teamScores }));
    act(() => mockHandlers.get('back-to-lobby')?.(payload));
    expect(result.current.gameResult).toBeNull();
    expect(result.current.currentRoomId).toBeNull();
  });

  it('keeps room identity after completion, clears the result on a new start and deduplicates starts', async () => {
    const { result } = renderHook(() => useGame());
    sessionStorage.setItem('roomId', 'pro-room');
    act(() => mockHandlers.get('game-state')?.(snapshot(false)));
    act(() => mockHandlers.get('game-over')?.({
      winner: 'Team 1', winningTeam: 1,
      finalScores: { 0: { play: 0, total: 0 }, 1: { play: 5, total: 5 } },
    }));
    expect(result.current.gameResult).not.toBeNull();
    expect(sessionStorage.getItem('roomId')).toBe('pro-room');
    let ack!: (error: Error | null, response: { success: boolean }) => void;
    mockSocket.emit.mockImplementation((event, _payload, callback) => {
      if (event === 'start-game') ack = callback;
    });
    const first = result.current.startGame();
    const second = result.current.startGame();
    expect(await second).toBe(false);
    expect(mockSocket.emit.mock.calls.filter(([event]) => event === 'start-game')).toHaveLength(1);
    ack(null, { success: true });
    expect(await first).toBe(true);
    act(() => mockHandlers.get('game-started')?.({
      players: snapshot(false).players, pointsToWin: 5, gameMode: 'pro', firstTurnRevealEnabled: false,
    }));
    expect(result.current.gameResult).toBeNull();
  });
});


describe('useGame round confirmation recovery', () => {
  beforeEach(() => {
    mockHandlers.clear();
    sessionStorage.clear();
    mockSocket.emit.mockClear();
    mockSocket.timeout.mockReturnValue(mockSocket);
  });

  it('チョンボ確認待ちは通知・スナップショットのどちらでも未加点になる', () => {
    const { result } = renderHook(() => useGame());
    const base = snapshot(false);
    const scores = { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } };
    const settlement = { roundNumber: 1, kind: 'chombo-correct' as const, awardedTeam: 1 as const, pointsAwarded: 5, scorePending: true };
    act(() => mockHandlers.get('game-state')?.(base));
    act(() => {
      mockHandlers.get('chombo-resolved')?.({ violatorSeatId: asSeatId('opponent'), reporterSeatId: asSeatId('viewer'), violationType: 'wrong-suit', isCorrect: true, awardedTeam: 1, scores, scorePending: true });
      mockHandlers.get('round-results')?.({ scores, settlement });
      mockHandlers.get('update-phase')?.({ phase: 'round-end', scores, winner: null, currentTrump: null });
    });
    expect(result.current.teamScores).toMatchObject(scores);
    expect(result.current.roundSettlement).toEqual(settlement);
    expect(result.current.notification).toBeNull();
    act(() => mockHandlers.get('game-state')?.({ ...base, gamePhase: 'round-end', teamScores: scores, roundSettlement: settlement, gameOver: null }));
    expect(result.current.roundSettlement).toEqual(settlement);
    expect(result.current.teamScores).toMatchObject(scores);
    expect(result.current.gameResult).toBeNull();
  });

  it('sends one round confirmation while awaiting an acknowledgement and permits retry', () => {
    mockSocket.timeout.mockReturnValue(mockSocket);
    let acknowledge!: (error: Error | null, response?: { success: boolean; error?: string }) => void;
    mockSocket.emit.mockImplementation((event, _payload, callback) => {
      if (event === 'confirm-round-results') acknowledge = callback;
    });
    const { result } = renderHook(() => useGame());
    act(() => mockHandlers.get('game-state')?.({ ...snapshot(false), gamePhase: 'round-end' }));
    act(() => {
      result.current.gameActions?.confirmRoundResults();
      result.current.gameActions?.confirmRoundResults();
    });
    expect(mockSocket.emit.mock.calls.filter(([event]) => event === 'confirm-round-results')).toHaveLength(1);
    act(() => acknowledge(new Error('timeout')));
    act(() => result.current.gameActions?.confirmRoundResults());
    expect(mockSocket.emit.mock.calls.filter(([event]) => event === 'confirm-round-results')).toHaveLength(2);
    act(() => acknowledge(null, { success: true }));
  });

  it.each(['match', 'phase', 'round'] as const)('ignores a delayed confirmation failure after changing %s', (boundary) => {
    let acknowledge!: (error: Error | null, response?: { success: boolean }) => void;
    mockSocket.emit.mockImplementation((event, _payload, callback) => {
      if (event === 'confirm-round-results') acknowledge = callback;
    });
    const { result } = renderHook(() => useGame());
    const waiting = {
      ...snapshot(false), matchId: 'match-1', gamePhase: 'round-end',
      roundSettlement: { roundNumber: 1, kind: 'chombo-correct', awardedTeam: 0, pointsAwarded: 5 },
    };
    act(() => mockHandlers.get('game-state')?.(waiting));
    act(() => result.current.gameActions?.confirmRoundResults());
    const next = boundary === 'match'
      ? { ...waiting, matchId: 'match-2' }
      : boundary === 'phase'
        ? { ...waiting, gamePhase: 'blow', roundSettlement: null }
        : { ...waiting, roundSettlement: { ...waiting.roundSettlement, roundNumber: 2 } };
    act(() => mockHandlers.get('game-state')?.(next));
    act(() => acknowledge(new Error('timeout')));
    expect(result.current.notification).toBeNull();
  });

  it.each([
    ['normal', 'host'], ['normal', 'player'], ['normal', 'spectator'],
    ['pro', 'host'], ['pro', 'player'], ['pro', 'spectator'],
  ] as const)('restores %s round-end for %s and clears it on next-round sync', (gameMode, role) => {
    const { result } = renderHook(() => useGame());
    const base = snapshot(role === 'spectator');
    const scores = { 0: { play: 0, total: 0 }, 1: { play: 3, total: 3 } };
    const settlement = {
      roundNumber: 1, kind: 'play' as const, declaringTeam: 0 as const,
      declaredPairs: 6, playedFieldsWon: 3, awardedUnplayedFields: 0,
      wonFields: 3, calculatedPoints: -3, awardedTeam: 1 as const, pointsAwarded: 3,
    };
    const waiting: GameStatePayload = {
      ...base, matchId: 'round-match', gameMode, gamePhase: 'round-end',
      hostSeatId: asSeatId(role === 'host' ? 'viewer' : 'opponent'),
      teamScores: scores, roundSettlement: settlement,
      currentTurnSeatId: null, gameOver: null,
      players: base.players.map((p) => ({ ...p, handCount: 0 })),
      yourHand: base.yourHand && [],
    };
    act(() => mockHandlers.get('game-state')?.(waiting));
    act(() => mockHandlers.get('game-state')?.(waiting));
    expect(result.current.gamePhase).toBe('round-end');
    expect(result.current.gameStarted).toBe(true);
    expect(result.current.gameResult).toBeNull();
    expect(result.current.roundSettlement).toEqual(settlement);
    expect(result.current.teamScores).toMatchObject(scores);
    expect(result.current.isHost).toBe(role === 'host');
    act(() => result.current.gameActions?.confirmRoundResults());
    expect(mockSocket.emit.mock.calls.filter(([event]) => event === 'confirm-round-results')).toHaveLength(role === 'host' ? 1 : 0);
    // 次ラウンドの通知を受け取らず、保存した状態だけで復帰する。
    act(() => mockHandlers.get('game-state')?.({
      ...waiting, gamePhase: 'blow', roundSettlement: null,
      teamScores: scores,
      currentTurnSeatId: asSeatId('opponent'),
      players: base.players.map((p) => ({ ...p, handCount: 2 })),
      yourHand: base.yourHand && ['A♠', 'K♥'],
    }));
    expect(result.current.roundSettlement).toBeNull();
    expect(result.current.gamePhase).toBe('blow');
    expect(result.current.gameResult).toBeNull();
    expect(result.current.teamScores[1].total).toBe(3);
    expect(result.current.firstTurnReveal).toBeNull();
  });
});
