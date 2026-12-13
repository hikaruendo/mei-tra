import { ComStrategyService } from '../../services/com-strategy.service';
import type { DomainPlayer, GameState, Team } from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';
import { ArenaSide, createSimulatorServices, runArena } from './arena';
import { FULL_DECK } from './deck';
import { isTrumpCard, opponentsOutOfTrumps } from './joseki';
import { seededRandom, shuffled } from './random';
import { playOut } from './round-simulator';
import { SearchComStrategy } from './search-strategy';

const services = createSimulatorServices();
const rule = new ComStrategyService(
  services.cardService,
  services.playService,
  services.blowService,
);
const search = (seed = 1) =>
  new SearchComStrategy(
    { ...services, rollout: rule },
    { timeMs: 60_000, maxSamples: 8, seed },
  );
const seats = ['s0', 's1', 's2', 's3'].map(asSeatId);

/** Seat 0 declared 6 pairs in herz; the round is played by the rule COM until `left` tricks remain. */
function midRound(seed: number, left: number): GameState {
  const deck = shuffled(FULL_DECK, seededRandom(seed));
  const players: DomainPlayer[] = seats.map((seatId, i) => ({
    seatId,
    name: seatId,
    team: (i % 2) as Team,
    hand: deck.slice(i * 10, i * 10 + 10),
    isPasser: i !== 0,
    isCOM: true,
  }));
  const declaration = {
    seatId: seats[0],
    team: 0 as Team,
    trumpType: 'herz' as const,
    numberOfPairs: 6,
    timestamp: 0,
  };
  const state: GameState = {
    players,
    currentSeatId: seats[0],
    gamePhase: 'play',
    deck: [],
    teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
    teamScoreRecords: { 0: [], 1: [] },
    blowState: {
      currentTrump: 'herz',
      currentHighestDeclaration: declaration,
      declarations: [declaration],
      actionHistory: [],
      isRoundCancelled: false,
      currentBlowIndex: 0,
    },
    playState: {
      currentField: {
        cards: [],
        playedBySeatIds: [],
        baseCard: '',
        dealerSeatId: seats[0],
        isComplete: false,
      },
      negriCard: deck[40],
      negriSeatId: seats[0],
      neguri: {},
      fields: [],
      openDeclared: false,
      revealedHands: {},
    },
    roundNumber: 1,
    pointsToWin: 17,
  };
  playOut(state, () => rule, services.playService, { stopAtRemaining: left });
  return state;
}

function seatToPlay(state: GameState): DomainPlayer {
  const field = state.playState!.currentField!;
  const index =
    field.cards.length === 0
      ? seats.indexOf(field.dealerSeatId)
      : (seats.indexOf(
          field.playedBySeatIds[field.playedBySeatIds.length - 1],
        ) +
          1) %
        4;
  return state.players[index];
}

describe('playOut', () => {
  it('ends after ten tricks when the declarer never set the negri aside', () => {
    const state = midRound(3, 4);
    const declarer = state.players[0];
    declarer.hand.push(state.playState!.negriCard!);
    state.playState!.negriCard = null;
    state.playState!.negriSeatId = null;

    playOut(state, () => rule, services.playService);

    expect(state.playState!.fields).toHaveLength(10);
    expect(state.players.map((player) => player.hand.length)).toEqual([
      1, 0, 0, 0,
    ]);
  });
});

describe('SearchComStrategy', () => {
  it('decides the same whatever the hidden hands hold', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const state = midRound(seed, 5);
      const me = seatToPlay(state);
      const others = state.players.filter((p) => p.seatId !== me.seatId);
      // Swap two hidden hands of the same size: nothing this seat can see changes.
      const [a, b] = others.filter(
        (p) => p.hand.length === others[0].hand.length,
      );
      const swapped = structuredClone(state);
      const sa = swapped.players.find((p) => p.seatId === a.seatId)!;
      const sb = swapped.players.find((p) => p.seatId === b.seatId)!;
      [sa.hand, sb.hand] = [sb.hand, sa.hand];

      const card = search().choosePlayCard(state, me);
      const cardSwapped = search().choosePlayCard(
        swapped,
        swapped.players.find((p) => p.seatId === me.seatId)!,
      );
      expect(cardSwapped).toBe(card);
    }
  });

  it('draws trumps without searching when the declaring team leads', () => {
    let checked = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const state = midRound(seed, 10);
      const declarer = state.players[0];
      const trumps = declarer.hand.filter(
        (card) =>
          card !== 'JOKER' &&
          services.cardService.getCardSuit(card, 'herz') === '♥',
      );
      if (trumps.length === 0) continue;
      const strongest = trumps.reduce((a, b) =>
        services.cardService.getCardStrength(b, '♥', 'herz') >
        services.cardService.getCardStrength(a, '♥', 'herz')
          ? b
          : a,
      );
      expect(search().choosePlay(state, declarer)).toEqual({
        card: strongest,
        searched: false,
      });
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('does not lead a trump the opponents cannot follow while it holds a plain card', () => {
    let checked = 0;
    for (let seed = 1; seed <= 60; seed++) {
      for (const left of [5, 4, 3]) {
        const state = midRound(seed, left);
        const player = seatToPlay(state);
        const isTrump = (card: string) =>
          isTrumpCard(card, 'herz', services.cardService);
        if (
          !player.hand.some(isTrump) ||
          player.hand.every((card) => card === 'JOKER' || isTrump(card)) ||
          !opponentsOutOfTrumps(state, player, 'normal', services.cardService)
        ) {
          continue;
        }
        expect(isTrump(search().choosePlay(state, player).card)).toBe(false);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('plays a legal card from its own hand', () => {
    for (let seed = 10; seed < 16; seed++) {
      const state = midRound(seed, 7);
      const me = seatToPlay(state);
      const card = search().choosePlayCard(state, me);
      expect(me.hand).toContain(card);
      expect(
        services.playService.getCardPlayError(
          me.hand,
          state.playState!.currentField!,
          'herz',
          card,
        ),
      ).toBeNull();
    }
  });

  it('decides close to its time limit even early in the round', () => {
    const strategy = new SearchComStrategy(
      { ...services, rollout: rule },
      { timeMs: 30, exactTricks: 9 },
    );
    for (let seed = 20; seed < 24; seed++) {
      const state = midRound(seed, 10);
      const started = performance.now();
      strategy.choosePlayCard(state, seatToPlay(state));
      expect(performance.now() - started).toBeLessThan(1000);
    }
  });

  it('chooses one of the four suits for a Joker lead', () => {
    const state = midRound(3, 6);
    const me = seatToPlay(state);
    const field = state.playState!.currentField!;
    field.cards = ['JOKER'];
    field.playedBySeatIds = [me.seatId];
    field.baseCard = 'JOKER';
    field.dealerSeatId = me.seatId;
    me.hand = me.hand.filter((card) => card !== 'JOKER');
    expect(['♠', '♥', '♦', '♣']).toContain(
      search().chooseBaseSuit(state, me),
    );
  });

  it('finishes whole rounds against the rule COM', () => {
    const side = (name: string, create: ArenaSide['create']): ArenaSide => ({
      name,
      create,
    });
    const report = runArena(
      side(
        'search',
        (s) =>
          new SearchComStrategy(
            {
              ...s,
              rollout: new ComStrategyService(
                s.cardService,
                s.playService,
                s.blowService,
              ),
            },
            { timeMs: 5, maxSamples: 3 },
          ),
      ),
      side(
        'rule',
        (s) =>
          new ComStrategyService(s.cardService, s.playService, s.blowService),
      ),
      2,
      4,
    );
    expect(report.sides[0].declarations + report.sides[1].declarations).toBe(4);
  });
});
