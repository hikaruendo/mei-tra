import { ComStrategyService } from '../../services/com-strategy.service';
import type {
  CompletedField,
  GameState,
  Team,
  TrumpType,
} from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';
import { createSimulatorServices } from './arena';
import { RolloutStrategy } from './rollout-strategy';

const services = createSimulatorServices();
const rule = new ComStrategyService(
  services.cardService,
  services.playService,
  services.blowService,
);
const create = (mode: 'normal' | 'pro') =>
  new RolloutStrategy(rule, services.cardService, services.playService, mode);
const rollout = create('normal');
const seats = ['s0', 's1', 's2', 's3'].map(asSeatId);

interface Scene {
  hand: string[];
  /** Cards on the table, in play order ending just before seat 0. */
  table?: string[];
  /** Finished tricks, each led by seat 0. */
  finished?: string[][];
  declarer?: number;
  trump?: TrumpType;
  otherHands?: string[][];
}

/** Seat 0 is to play; seats 1 and 3 are its opponents. */
function scene({
  hand,
  table = [],
  finished = [],
  declarer = 0,
  trump = 'herz',
  otherHands = [[], [], []],
}: Scene): GameState {
  const playedBySeatIds = table.map((_, i) => seats[4 - table.length + i]);
  const declaration = {
    seatId: seats[declarer],
    trumpType: trump,
    numberOfPairs: 6,
    timestamp: 0,
  };
  return {
    players: seats.map((seatId, i) => ({
      seatId,
      name: seatId,
      team: (i % 2) as Team,
      hand: i === 0 ? hand : otherHands[i - 1],
      isPasser: false,
      isCOM: true,
    })),
    currentSeatId: seats[0],
    gamePhase: 'play',
    deck: [],
    teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
    teamScoreRecords: { 0: [], 1: [] },
    blowState: {
      currentTrump: trump,
      currentHighestDeclaration: declaration,
      declarations: [declaration],
      actionHistory: [],
      isRoundCancelled: false,
      currentBlowIndex: 0,
    },
    playState: {
      currentField: {
        cards: table,
        playedBySeatIds,
        baseCard: table[0] ?? '',
        dealerSeatId: playedBySeatIds[0] ?? seats[0],
        isComplete: false,
      },
      negriCard: null,
      negriSeatId: seats[declarer],
      neguri: {},
      fields: finished.map(
        (cards): CompletedField => ({
          cards,
          winnerSeatId: seats[0],
          winnerTeam: 0,
          dealerSeatId: seats[0],
        }),
      ),
      openDeclared: false,
      revealedHands: {},
    },
    roundNumber: 1,
    pointsToWin: 10,
  };
}

const play = (strategy: RolloutStrategy | ComStrategyService, state: Scene) => {
  const world = scene(state);
  return strategy.choosePlayCard(world, world.players[0]);
};

describe('RolloutStrategy', () => {
  it('stops drawing trumps once both opponents have shown out of them', () => {
    const state: Scene = {
      hand: ['K♥', 'Q♥', '6♠', '9♣', '7♦'],
      finished: [['A♥', '5♠', '5♥', '5♣']],
    };

    expect(play(rule, state)).toBe('K♥');
    expect(play(rollout, state)).not.toMatch(/♥/);
    expect(play(create('pro'), state)).toBe('K♥');
  });

  it('keeps drawing trumps while an opponent may still hold one', () => {
    expect(
      play(rollout, {
        hand: ['K♥', 'Q♥', '6♠', '9♣', '7♦'],
        finished: [['A♥', '5♠', '5♥', '6♥']],
      }),
    ).toBe(
      play(rule, {
        hand: ['K♥', 'Q♥', '6♠', '9♣', '7♦'],
        finished: [['A♥', '5♠', '5♥', '6♥']],
      }),
    );
  });

  it('leads a card that no unseen card of its suit beats when defending', () => {
    expect(
      play(rollout, { hand: ['A♠', '6♣', '7♦', '8♦', '9♦'], declarer: 1 }),
    ).toBe('A♠');
  });

  it('plays its strongest winner third when the last opponent may beat a low one', () => {
    const state: Scene = { hand: ['9♠', 'Q♠', '5♦'], table: ['6♠', '8♠'] };

    expect(scene(state).playState!.currentField!.playedBySeatIds).toEqual([
      seats[2],
      seats[3],
    ]);
    expect(play(rule, state)).toBe('9♠');
    expect(play(rollout, state)).toBe('Q♠');
  });

  it('covers the winning card of its partner only when that card can be beaten', () => {
    expect(play(rollout, { hand: ['A♠', '5♠'], table: ['Q♠', '6♠'] })).toBe(
      'A♠',
    );
    expect(play(rollout, { hand: ['K♠', '5♠'], table: ['A♠', '6♠'] })).toBe(
      '5♠',
    );
  });

  it('does not read the other hands', () => {
    const state: Scene = { hand: ['9♠', 'Q♠', '5♦'], table: ['6♠', '8♠'] };

    expect(
      play(rollout, { ...state, otherHands: [['A♠'], ['K♠'], ['10♠']] }),
    ).toBe(
      play(rollout, { ...state, otherHands: [['5♣'], ['6♣'], ['7♣']] }),
    );
  });
});
