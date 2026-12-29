import { ComStrategyService } from '../../services/com-strategy.service';
import type {
  DomainPlayer,
  GameState,
  Team,
  TrumpType,
} from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';
import { createSimulatorServices } from './arena';
import { COM_PERSONALITIES, ComPersonality } from './com-personality';
import { FULL_DECK } from './deck';
import { buildComObservation } from './observation';
import { seededRandom, shuffled } from './random';
import { sampleBlowDeal } from './sampler';
import { SearchComStrategy } from './search-strategy';

const services = createSimulatorServices();
const rule = new ComStrategyService(
  services.cardService,
  services.playService,
  services.blowService,
);
const search = (timeMs = 60_000) =>
  new SearchComStrategy({ ...services, rollout: rule }, { timeMs, seed: 5 });
const seats = ['s0', 's1', 's2', 's3'].map(asSeatId);

/** Seat 3 blows last. Seats 0 to 2 made the given declarations, or passed. */
function lastToBlow(
  hand: string[],
  declared: Array<[seat: number, trumpType: TrumpType, pairs: number]> = [],
): { state: GameState; me: DomainPlayer } {
  const rest = shuffled(
    FULL_DECK.filter((card) => !hand.includes(card)),
    seededRandom(2),
  );
  const players: DomainPlayer[] = seats.map((seatId, i) => ({
    seatId,
    name: seatId,
    team: (i % 2) as Team,
    hand: i === 3 ? hand : rest.slice(i * 10, i * 10 + 10),
    isPasser: false,
    isCOM: true,
  }));
  const declarations = declared.map(([seat, trumpType, numberOfPairs]) => ({
    seatId: seats[seat],
    trumpType,
    numberOfPairs,
    timestamp: seat,
  }));
  const state: GameState = {
    players,
    currentSeatId: seats[3],
    gamePhase: 'blow',
    deck: [],
    agari: rest[30],
    teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
    teamScoreRecords: { 0: [], 1: [] },
    blowState: {
      currentTrump: null,
      currentHighestDeclaration: declarations[declarations.length - 1] ?? null,
      declarations,
      actionHistory: [],
      isRoundCancelled: false,
      currentBlowIndex: 0,
    },
    roundNumber: 1,
    pointsToWin: 17,
  };
  return { state, me: players[3] };
}

const STRONG_HERZ = 'JOKER J♥ J♦ A♥ K♥ Q♥ 10♥ A♠ K♠ A♣'.split(' ');

const withPersonality = (name: ComPersonality['name'], seed: number) =>
  new SearchComStrategy(
    { ...services, rollout: rule },
    {
      timeMs: 60_000,
      maxSamples: 20,
      seed,
      personality: COM_PERSONALITIES.find((p) => p.name === name),
    },
  );
const seeds = Array.from({ length: 12 }, (_, i) => i + 1);

describe('SearchComStrategy blow with a personality', () => {
  it('opens a strong hand above 6 pairs when bold', () => {
    const { state, me } = lastToBlow(STRONG_HERZ);
    for (const seed of seeds) {
      const action = withPersonality('bold', seed).chooseBlowAction(state, me);
      const pairs =
        action.type === 'declare' ? action.declaration.numberOfPairs : 0;
      expect([7, 8]).toContain(pairs);
    }
  });

  it('only opens at 6 pairs when steady', () => {
    const { state, me } = lastToBlow(STRONG_HERZ);
    for (const seed of seeds) {
      expect(
        withPersonality('steady', seed).chooseBlowAction(state, me),
      ).toMatchObject({ declaration: { numberOfPairs: 6 } });
    }
  });

  it("never raises a partner on a close call, so it does not take the partner's round away", () => {
    const hand = 'JOKER J♣ Q♣ 7♣ 5♦ 8♦ 9♠ 6♠ 10♥ 7♥'.split(' ');
    const { state, me } = lastToBlow(hand, [[1, 'herz', 6]]);
    for (const { name } of COM_PERSONALITIES) {
      for (const seed of seeds.slice(0, 4)) {
        expect(withPersonality(name, seed).chooseBlowAction(state, me)).toEqual(
          { type: 'pass' },
        );
      }
    }
  });
});

describe('SearchComStrategy blow', () => {
  it('declares the lowest pairs the round allows, however strong the hand', () => {
    const { state, me } = lastToBlow(STRONG_HERZ);
    expect(search().chooseBlow(state, me)).toEqual({
      action: {
        type: 'declare',
        declaration: { trumpType: 'herz', numberOfPairs: 6 },
      },
      searched: true,
    });
  });

  it('declares on many low trumps the rule COM passes', () => {
    const hand = '5♥ 6♥ 7♥ 9♥ K♥ 10♠ A♠ 8♦ 9♦ 7♣'.split(' ');
    const { state, me } = lastToBlow(hand);
    expect(rule.chooseBlowAction(state, me)).toEqual({ type: 'pass' });
    expect(search().chooseBlowAction(state, me)).toMatchObject({
      type: 'declare',
      declaration: { trumpType: 'herz' },
    });
  });

  it('does not raise a partner last to blow, where the rule COM does', () => {
    const hand = 'JOKER J♣ Q♣ 7♣ 5♦ 8♦ 9♠ 6♠ 10♥ 7♥'.split(' ');
    const { state, me } = lastToBlow(hand, [[1, 'herz', 6]]);
    expect(rule.chooseBlowAction(state, me).type).toBe('declare');
    expect(search().chooseBlowAction(state, me)).toEqual({ type: 'pass' });
  });

  it('raises a partner only when the raise scores clearly better', () => {
    const slightlyBetter = '7♦ Q♦ K♦ 10♣ J♣ A♣ 10♥ Q♠ K♠ J♠'.split(
      ' ',
    );
    const partner = lastToBlow(slightlyBetter, [[1, 'zuppe', 6]]);
    expect(search().chooseBlowAction(partner.state, partner.me)).toEqual({
      type: 'pass',
    });

    const clearlyBetter = '5♦ 10♦ J♦ K♦ A♦ 9♥ J♥ 5♣ 7♣ 5♠'.split(' ');
    const raise = lastToBlow(clearlyBetter, [[1, 'zuppe', 6]]);
    expect(search().chooseBlowAction(raise.state, raise.me)).toEqual({
      type: 'declare',
      declaration: { trumpType: 'daiya', numberOfPairs: 6 },
    });
  });

  it('declares its own long suit instead of raising an opponent in the suit they declared', () => {
    const hand = '8♠ J♠ Q♠ Q♦ A♣ 5♥ 6♥ 7♥ 9♥ K♥'.split(' ');
    const { state, me } = lastToBlow(hand, [[2, 'zuppe', 6]]);
    expect(rule.chooseBlowAction(state, me)).toMatchObject({
      type: 'declare',
      declaration: { trumpType: 'zuppe' },
    });
    expect(search().chooseBlowAction(state, me)).toEqual({
      type: 'declare',
      declaration: { trumpType: 'herz', numberOfPairs: 6 },
    });
  });

  it('does not overcall a suit with ノートラ on three top cards', () => {
    const hand = '8♠ K♠ J♥ 9♣ 10♣ Q♣ 7♦ A♦ A♥ 6♥'.split(' ');
    const { state, me } = lastToBlow(hand, [[2, 'zuppe', 6]]);
    expect(search().chooseBlowAction(state, me)).not.toMatchObject({
      declaration: { trumpType: 'tra' },
    });
  });

  it('declares ノートラ on four top cards when it scores best', () => {
    const hand = 'JOKER A♠ A♥ A♦ K♦ 5♦ 7♣ 6♠ 9♥ 8♣'.split(' ');
    const { state, me } = lastToBlow(hand, [[2, 'zuppe', 6]]);
    expect(search().chooseBlowAction(state, me)).toEqual({
      type: 'declare',
      declaration: { trumpType: 'tra', numberOfPairs: 6 },
    });
  });

  it('decides the same whatever the hidden hands and the agari hold', () => {
    const { state, me } = lastToBlow(STRONG_HERZ, [[0, 'club', 6]]);
    const swapped = structuredClone(state);
    [swapped.players[0].hand, swapped.players[1].hand] = [
      swapped.players[1].hand,
      swapped.players[0].hand,
    ];
    const agari = swapped.agari!;
    swapped.agari = swapped.players[2].hand[0];
    swapped.players[2].hand[0] = agari;
    expect(search().chooseBlow(swapped, swapped.players[3])).toEqual(
      search().chooseBlow(state, me),
    );
  });

  it('passes without a search when ノートラ 10 leaves nothing to declare', () => {
    const { state, me } = lastToBlow(STRONG_HERZ, [[0, 'tra', 10]]);
    expect(search().chooseBlow(state, me)).toEqual({
      action: { type: 'pass' },
      searched: false,
    });
  });

  it('leaves the rule action when the seat already declared, is broken, or time runs out', () => {
    const declared = lastToBlow(STRONG_HERZ, [[3, 'herz', 6]]);
    expect(search().chooseBlow(declared.state, declared.me)).toEqual({
      action: { type: 'skip' },
      searched: false,
    });
    const broken = lastToBlow(STRONG_HERZ);
    broken.me.hasBroken = true;
    expect(search().chooseBlow(broken.state, broken.me)).toEqual({
      action: { type: 'pass' },
      searched: false,
    });
    const late = lastToBlow(STRONG_HERZ);
    expect(search(-1).chooseBlow(late.state, late.me)).toEqual({
      action: rule.chooseBlowAction(late.state, late.me),
      searched: false,
    });
  });

  it('deals a seat that declared a suit at least four of its trumps', () => {
    const { state } = lastToBlow(
      'A♠ K♠ Q♠ 10♠ 9♠ 8♦ 7♦ 6♣ 5♣ 9♣'.split(' '),
      [[0, 'herz', 6]],
    );
    const observation = buildComObservation(state, seats[3], 'normal');
    const random = seededRandom(9);
    for (let i = 0; i < 50; i++) {
      const deal = sampleBlowDeal(observation, services.cardService, random);
      const trumps = deal.hands
        .get(seats[0])!
        .filter(
          (card) => card === 'JOKER' || card === 'J♦' || /♥$/.test(card),
        );
      expect(trumps.length).toBeGreaterThanOrEqual(4);
    }
  });
});
