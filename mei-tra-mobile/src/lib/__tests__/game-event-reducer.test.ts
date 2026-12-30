import type { GameStatePayload, PlayerContract } from '@meitra/contracts/game';
import { asSeatId } from '@meitra/contracts/ids';
import {
  createEmptyGameEventState,
  createGameEventStateFromSnapshot,
  reduceGameEvent,
} from '@meitra/game-client/game-event-reducer';

const createPlayer = (seatId: string, hand: string[]): PlayerContract => ({
  socketId: `socket-${seatId}`,
  seatId: asSeatId(seatId),
  name: seatId,
  team: seatId === 'seat-1' ? 0 : 1,
  handCount: hand.length,
  isPasser: false,
});

describe('reduceGameEvent', () => {
  it('keeps the server settlement through round end and clears it for the next hand', () => {
    const settlement = {
      roundNumber: 1,
      kind: 'play' as const,
      declaringTeam: 0 as const,
      declaredPairs: 6,
      playedFieldsWon: 7,
      awardedUnplayedFields: 0,
      wonFields: 7,
      calculatedPoints: 1.5,
      awardedTeam: 0 as const,
      pointsAwarded: 1.5,
    };
    const afterResult = reduceGameEvent(createEmptyGameEventState(), {
      type: 'round-results',
      payload: {
        scores: {
          0: { play: 1.5, total: 1.5 },
          1: { play: 0, total: 0 },
        },
        settlement,
      },
    });
    expect(afterResult.roundSettlement).toEqual(settlement);
    expect(createGameEventStateFromSnapshot({
      players: [],
      gamePhase: 'round-end',
      currentField: null,
      currentTurnSeatId: null,
      blowState: afterResult.blowState,
      teamScores: afterResult.teamScores,
      roundSettlement: settlement,
      youSeatId: null,
      negriCard: null,
      negriSeatId: null,
      fields: [],
      roomId: 'room-1',
      hostSeatId: asSeatId('seat-1'),
      pointsToWin: 20,
    }).roundSettlement).toEqual(settlement);
    const nextRound = reduceGameEvent(afterResult, {
      type: 'new-round-started',
      payload: {
        players: [],
        currentTurnSeatId: asSeatId('seat-1'),
        gamePhase: 'blow',
        currentField: null,
        completedFields: [],
        negriCard: null,
        negriSeatId: null,
        revealedAgari: null,
        currentTrump: null,
        currentHighestDeclaration: null,
        blowDeclarations: [],
      },
    });
    expect(nextRound.roundSettlement).toBeNull();
  });

  it('applies chombo result scores to the shared game state', () => {
    const state = createEmptyGameEventState();

    const next = reduceGameEvent(state, {
      type: 'chombo-resolved',
      payload: {
        violatorSeatId: asSeatId('seat-1'),
        reporterSeatId: asSeatId('seat-2'),
        violationType: 'negri-forget',
        isCorrect: true,
        awardedTeam: 1,
        scores: {
          0: { play: 0, total: 0 },
          1: { play: 5, total: 5 },
        },
      },
    });

    expect(next.teamScores[1]).toEqual({ play: 5, total: 5 });
  });

  describe('the Agari', () => {
    const seat = asSeatId('seat-1');
    const reveal = {
      type: 'reveal-agari' as const,
      payload: { roomId: 'room-1', agari: 'J♠', message: '', seatId: seat },
    };
    const field = {
      cards: ['5♣'],
      playedBySeatIds: [seat],
      baseCard: '5♣',
      dealerSeatId: seat,
      isComplete: false,
    };
    const shown = () =>
      reduceGameEvent(
        { ...createEmptyGameEventState(), gamePhase: 'play' as const },
        reveal,
      );

    it.each([
      ['a card is played', { type: 'card-played' as const, payload: { seatId: seat, card: '5♣', players: [], field, nextSeatId: asSeatId('seat-2') } }],
      ['the Negri is set aside', { type: 'play-setup-complete' as const, payload: { negriCard: '5♣', negriSeatId: seat, startingSeatId: seat } }],
      ['an open is declared', { type: 'open-declared' as const, payload: { declarerSeatId: seat, hand: ['5♣'], valid: true } }],
    ] as const)('goes when %s, and a late reveal does not bring it back', (_, event) => {
      expect(shown().revealedAgari).toBe('J♠');
      const next = reduceGameEvent(shown(), event as Parameters<typeof reduceGameEvent>[1]);
      expect(next.revealedAgari).toBeNull();
      expect(reduceGameEvent(next, reveal).revealedAgari).toBeNull();
    });

    it('stays away once the first field is complete', () => {
      const played = reduceGameEvent(shown(), {
        type: 'card-played',
        payload: { seatId: seat, card: '5♣', players: [], field },
      });
      const next = reduceGameEvent(played, {
        type: 'field-complete',
        payload: {
          winnerSeatId: seat,
          field: { cards: ['5♣'], winnerSeatId: seat, winnerTeam: 0, dealerSeatId: seat },
          nextSeatId: seat,
        },
      });
      expect(next.currentField?.cards).toEqual([]);
      expect(reduceGameEvent(next, reveal).revealedAgari).toBeNull();
    });
  });

  it('uses only canonical seat fields through one event path', () => {
    const players = [
      createPlayer('seat-1', ['5♣']),
      createPlayer('seat-2', ['6♣']),
    ];
    const state = {
      ...createEmptyGameEventState(),
      players,
      gamePhase: 'play' as const,
    };

    const afterCard = reduceGameEvent(state, {
      type: 'card-played',
      payload: {
        seatId: asSeatId('seat-1'),
        card: '5♣',
        players: [createPlayer('seat-1', []), createPlayer('seat-2', ['6♣'])],
        field: {
          cards: ['5♣'],
          playedBySeatIds: [asSeatId('seat-1')],
          baseCard: '5♣',
          dealerSeatId: asSeatId('seat-1'),
          isComplete: false,
        },
        nextSeatId: asSeatId('seat-2'),
      },
    });

    expect(afterCard.currentTurnSeatId).toBe('seat-2');
    expect(afterCard.currentField?.playedBySeatIds).toEqual(['seat-1']);
  });

  it('keeps the server turn when card-played omits nextSeatId', () => {
    const state = {
      ...createEmptyGameEventState(),
      players: [
        createPlayer('seat-1', ['5♣']),
        createPlayer('seat-2', ['6♣']),
      ],
      currentTurnSeatId: asSeatId('seat-1'),
      gamePhase: 'play' as const,
    };

    const next = reduceGameEvent(state, {
      type: 'card-played',
      payload: {
        seatId: asSeatId('seat-1'),
        card: '5♣',
        players: [createPlayer('seat-1', []), createPlayer('seat-2', ['6♣'])],
        field: {
          cards: ['5♣'],
          playedBySeatIds: [asSeatId('seat-1')],
          baseCard: '5♣',
          dealerSeatId: asSeatId('seat-1'),
          isComplete: false,
        },
      },
    });

    expect(next.currentTurnSeatId).toBe('seat-1');
  });

  it('leaves the hands to the authoritative players sync', () => {
    const state = {
      ...createEmptyGameEventState(),
      players: [
        createPlayer('seat-1', ['5♣', '6♣']),
        createPlayer('seat-2', ['5♣', '7♣']),
      ],
      blowState: {
        ...createEmptyGameEventState().blowState,
        currentHighestDeclaration: {
          seatId: asSeatId('seat-1'),
          trumpType: 'club' as const,
          numberOfPairs: 6,
          timestamp: 1,
        },
      },
    };

    const next = reduceGameEvent(state, {
      type: 'play-setup-complete',
      payload: {
        negriCard: '5♣',
        negriSeatId: asSeatId('seat-1'),
        startingSeatId: asSeatId('seat-1'),
      },
    });

    // SelectNegriUseCase emits the players with the negri already removed
    // right before this event, so trimming the hand again here would only let
    // a stale copy of the players win.
    expect(next.players).toBe(state.players);
    expect(next.negriCard).toBe('5♣');
    expect(next.negriSeatId).toBe('seat-1');
    expect(next.blowState.currentTrump).toBe('club');
  });

  it('deduplicates completed fields across repeated Socket delivery', () => {
    const state = createEmptyGameEventState();
    const payload = {
      winnerSeatId: asSeatId('seat-1'),
      nextSeatId: asSeatId('seat-1'),
      field: {
        cards: ['5♣', '6♣', '7♣', '8♣'],
        winnerSeatId: asSeatId('seat-1'),
        winnerTeam: 0 as const,
        dealerSeatId: asSeatId('seat-2'),
      },
    };

    const once = reduceGameEvent(state, {
      type: 'field-complete',
      payload,
    });
    const twice = reduceGameEvent(once, {
      type: 'field-complete',
      payload,
    });

    expect(twice.fields).toHaveLength(1);
    expect(twice.currentField?.dealerSeatId).toBe('seat-1');
  });
});

describe('revealed hand events', () => {
  it('shows a broken hand until the redeal', () => {
    const revealed = reduceGameEvent(createEmptyGameEventState(), {
      type: 'broken-hand-revealed',
      payload: { seatId: asSeatId('seat-1'), hand: ['2♠', '3♠'] },
    });
    expect(revealed.revealedHands).toEqual({ 'seat-1': ['2♠', '3♠'] });

    const redealt = reduceGameEvent(revealed, {
      type: 'broken',
      payload: {
        nextSeatId: asSeatId('seat-2'),
        players: [],
        gamePhase: 'blow',
      },
    });
    expect(redealt.revealedHands).toEqual({});
  });

  it('drops a played card from a revealed hand', () => {
    const state = {
      ...createEmptyGameEventState(),
      players: [createPlayer('seat-1', ['5♣', '6♣'])],
      revealedHands: { [asSeatId('seat-1')]: ['5♣', '6♣'] },
      gamePhase: 'play' as const,
    };

    const next = reduceGameEvent(state, {
      type: 'card-played',
      payload: {
        seatId: asSeatId('seat-1'),
        card: '5♣',
        players: [createPlayer('seat-1', ['6♣'])],
        field: {
          cards: ['5♣'],
          playedBySeatIds: [asSeatId('seat-1')],
          baseCard: '5♣',
          dealerSeatId: asSeatId('seat-1'),
          isComplete: false,
        },
        nextSeatId: asSeatId('seat-2'),
      },
    });

    expect(next.revealedHands).toEqual({ 'seat-1': ['6♣'] });
  });
});

describe('own hand', () => {
  const field = {
    cards: ['5♣'],
    playedBySeatIds: [asSeatId('seat-1')],
    baseCard: '5♣',
    dealerSeatId: asSeatId('seat-1'),
    isComplete: false,
  };

  it('takes the hand from hand-updated', () => {
    const next = reduceGameEvent(createEmptyGameEventState(), {
      type: 'hand-updated',
      payload: { roomId: 'room-1', seatId: asSeatId('seat-1'), hand: ['5♣'] },
    });

    expect(next.ownHand).toEqual(['5♣']);
  });

  it('drops a played card from the own hand before its hand-updated arrives', () => {
    const state = { ...createEmptyGameEventState(), ownHand: ['5♣', '6♣'] };

    const next = reduceGameEvent(state, {
      type: 'card-played',
      payload: {
        seatId: asSeatId('seat-1'),
        card: '5♣',
        players: [createPlayer('seat-1', ['6♣'])],
        field,
        nextSeatId: asSeatId('seat-2'),
      },
    });

    expect(next.ownHand).toEqual(['6♣']);
  });

  it('keeps the own hand when another seat plays', () => {
    const state = { ...createEmptyGameEventState(), ownHand: ['6♣'] };

    const next = reduceGameEvent(state, {
      type: 'card-played',
      payload: {
        seatId: asSeatId('seat-2'),
        card: '5♣',
        players: [],
        field,
        nextSeatId: asSeatId('seat-1'),
      },
    });

    expect(next.ownHand).toBe(state.ownHand);
  });

  it('drops a played card from the spectator view of that seat', () => {
    const state = {
      ...createEmptyGameEventState(),
      spectatorHands: {
        [asSeatId('seat-1')]: ['5♣', '6♣'],
        [asSeatId('seat-2')]: ['7♣'],
      },
    };

    const next = reduceGameEvent(state, {
      type: 'card-played',
      payload: {
        seatId: asSeatId('seat-1'),
        card: '5♣',
        players: [],
        field,
        nextSeatId: asSeatId('seat-2'),
      },
    });

    expect(next.spectatorHands).toEqual({ 'seat-1': ['6♣'], 'seat-2': ['7♣'] });
  });

  it('reads the own hand and spectator hands from a snapshot', () => {
    const state = createGameEventStateFromSnapshot({
      roomId: 'room-1',
      players: [createPlayer('seat-1', ['5♣'])],
      yourHand: ['5♣'],
      spectatorHands: { [asSeatId('seat-1')]: ['5♣'] },
      gamePhase: 'play',
      currentField: null,
      currentTurnSeatId: null,
      blowState: createEmptyGameEventState().blowState,
      teamScores: createEmptyGameEventState().teamScores,
      youSeatId: asSeatId('seat-1'),
      negriCard: null,
      negriSeatId: null,
      fields: [],
      hostSeatId: asSeatId('seat-1'),
      pointsToWin: 17,
    });

    expect(state.ownHand).toEqual(['5♣']);
    expect(state.spectatorHands).toEqual({ 'seat-1': ['5♣'] });
  });
});

describe('open declaration events', () => {
  it('retains the explicitly revealed hand without exposing other hands', () => {
    const state = createEmptyGameEventState();

    const next = reduceGameEvent(state, {
      type: 'open-declared',
      payload: {
        declarerSeatId: 'seat-1' as import('@meitra/contracts/ids').SeatId,
        hand: ['A♠', 'K♠'],
        valid: true,
      },
    });

    expect(next.revealedHands).toEqual({ 'seat-1': ['A♠', 'K♠'] });
    expect(next.openDeclared).toBe(true);
    expect(next.openResolved).toBe(true);
  });

  it('replays the pro-mode lifecycle to the same state as a reconnect snapshot', () => {
    const field = {
      cards: ['5♣', '6♣'],
      winnerSeatId: asSeatId('seat-1'),
      winnerTeam: 0 as const,
      dealerSeatId: asSeatId('seat-2'),
    };
    const initial: GameStatePayload = {
      roomId: 'room-1',
      gameMode: 'pro',
      players: [createPlayer('seat-1', ['5♣']), createPlayer('seat-2', [])],
      gamePhase: 'play',
      currentField: null,
      currentTurnSeatId: asSeatId('seat-1'),
      blowState: createEmptyGameEventState().blowState,
      teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
      youSeatId: asSeatId('seat-1'),
      isSpectator: false,
      negriCard: '7♣',
      negriSeatId: asSeatId('seat-1'),
      fields: [],
      hostSeatId: asSeatId('seat-1'),
      pointsToWin: 12,
    };
    let live = createGameEventStateFromSnapshot(initial);
    live = reduceGameEvent(live, {
      type: 'open-declared',
      payload: { declarerSeatId: asSeatId('seat-1'), hand: ['5♣'], valid: true },
    });
    live = reduceGameEvent(live, {
      type: 'chombo-resolved',
      payload: {
        violatorSeatId: asSeatId('seat-2'),
        reporterSeatId: asSeatId('seat-1'),
        violationType: 'last-tanzen',
        isCorrect: true,
        awardedTeam: 0,
        scores: { 0: { play: 5, total: 5 }, 1: { play: 0, total: 0 } },
      },
    });
    live = reduceGameEvent(live, {
      type: 'field-complete',
      payload: {
        winnerSeatId: asSeatId('seat-1'),
        nextSeatId: asSeatId('seat-2'),
        field,
      },
    });

    const reconnect = createGameEventStateFromSnapshot({
      ...initial,
      currentTurnSeatId: asSeatId('seat-2'),
      currentField: {
        cards: [],
        playedBySeatIds: [],
        baseCard: '',
        dealerSeatId: asSeatId('seat-2'),
        isComplete: false,
      },
      teamScores: { 0: { play: 5, total: 5 }, 1: { play: 0, total: 0 } },
      revealedHands: {
        [asSeatId('seat-1')]: ['5♣'],
      },
      openDeclared: true,
      openResolved: true,
      fields: [field],
    });

    expect(live).toMatchObject(reconnect);
  });
});
