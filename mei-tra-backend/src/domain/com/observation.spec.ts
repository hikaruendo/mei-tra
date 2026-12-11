import { CardService } from '../../services/card.service';
import type { DomainPlayer, GameState, Team } from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';
import { FULL_DECK } from './deck';
import { buildComObservation } from './observation';
import { seededRandom } from './random';
import { inferConstraints, sampleDeal } from './sampler';

const cardService = new CardService();
const [north, east, south, west] = ['n', 'e', 's', 'w'].map(asSeatId);

function player(seatId: string, team: Team, hand: string[]): DomainPlayer {
  return {
    seatId: asSeatId(seatId),
    name: seatId,
    team,
    hand,
    isPasser: false,
  };
}

/**
 * Play phase, herz trump, north declared and set 9♣ aside. One field is done
 * (east failed to follow spades); in the current field west led a diamond.
 */
function playState(): GameState {
  return {
    players: [
      player('n', 0, [
        'A♥',
        'K♥',
        'Q♥',
        '10♥',
        'A♦',
        'K♦',
        'Q♦',
        'A♣',
        'K♣',
      ]),
      player('e', 1, [
        '5♥',
        '6♥',
        '7♥',
        '5♦',
        '6♦',
        '7♦',
        '5♣',
        '6♣',
        '7♣',
      ]),
      player('s', 0, [
        '8♥',
        '9♥',
        '8♦',
        '9♦',
        '10♦',
        '8♣',
        '10♣',
        'Q♣',
        'J♣',
      ]),
      player('w', 1, ['5♠', '6♠', '7♠', '8♠', '9♠', '10♠', 'Q♠', 'K♠']),
    ],
    currentSeatId: north,
    gamePhase: 'play',
    deck: [],
    teamScores: { 0: { play: 0, total: 3 }, 1: { play: 0, total: 5 } },
    teamScoreRecords: { 0: [], 1: [] },
    blowState: {
      currentTrump: 'herz',
      currentHighestDeclaration: {
        seatId: north,
        team: 0,
        trumpType: 'herz',
        numberOfPairs: 7,
        timestamp: 1,
      },
      declarations: [],
      actionHistory: [],
      isRoundCancelled: false,
      currentBlowIndex: 0,
    },
    playState: {
      currentField: {
        cards: ['J♦'],
        playedBySeatIds: [west],
        baseCard: 'J♦',
        dealerSeatId: west,
        isComplete: false,
      },
      negriCard: '9♣',
      negriSeatId: north,
      neguri: {},
      fields: [
        {
          cards: ['A♠', 'J♥', 'J♠', 'JOKER'],
          winnerSeatId: west,
          winnerTeam: 1,
          dealerSeatId: north,
        },
      ],
      openDeclared: false,
      revealedHands: {},
    },
    roundNumber: 2,
    pointsToWin: 17,
  };
}

describe('buildComObservation', () => {
  it('gives a seat only its own hand and the hand counts of the others', () => {
    const observation = buildComObservation(playState(), east, 'normal');

    expect(observation.hand).toEqual(playState().players[1].hand);
    expect(observation.seats.map((seat) => seat.handCount)).toEqual([
      9, 9, 9, 8,
    ]);
    expect(JSON.stringify(observation)).not.toContain('A♣');
    expect(observation.negriCard).toBeNull();
  });

  it('lets the declarer see the negri it set aside', () => {
    const observation = buildComObservation(playState(), north, 'normal');
    expect(observation.negriCard).toBe('9♣');
  });

  it('shows revealed cards of other seats', () => {
    const state = playState();
    state.playState!.revealedHands = { [south]: ['8♥', '9♥'] };
    const observation = buildComObservation(state, east, 'normal');
    expect(observation.seats[2].revealed).toEqual(['8♥', '9♥']);
  });
});

describe('sampleDeal', () => {
  it('deals every unseen card once, keeping each hand size', () => {
    const observation = buildComObservation(playState(), east, 'normal');
    const random = seededRandom(1);
    for (let i = 0; i < 50; i++) {
      const deal = sampleDeal(observation, cardService, random);
      const all = [
        ...[...deal.hands.values()].flat(),
        ...deal.deadCards,
        ...observation.completedFields.flatMap((field) => field.cards),
        ...observation.currentField!.cards,
      ];
      expect(all.sort()).toEqual([...FULL_DECK].sort());
      expect(deal.hands.get(north)).toHaveLength(9);
      expect(deal.hands.get(west)).toHaveLength(8);
      expect(deal.hands.get(east)).toEqual(observation.hand);
      expect(deal.deadCards).toHaveLength(1);
      expect(deal.relaxed).toBe(false);
    }
  });

  it('keeps a suit away from a seat that failed to follow it', () => {
    const observation = buildComObservation(playState(), north, 'normal');
    const constraints = inferConstraints(observation, cardService);
    // East played J♥ (trump) on a spade lead, so east holds no spades.
    expect([...constraints.get(east)!.voidSuits]).toEqual(['♠']);

    const random = seededRandom(2);
    for (let i = 0; i < 50; i++) {
      const deal = sampleDeal(observation, cardService, random);
      expect(deal.hands.get(east)!.some((card) => card.endsWith('♠'))).toBe(
        false,
      );
    }
  });

  it('infers the Joker is elsewhere when a trump lead went unfollowed', () => {
    const state = playState();
    state.playState!.currentField = {
      cards: ['A♥', '5♠'],
      playedBySeatIds: [north, east],
      baseCard: 'A♥',
      dealerSeatId: north,
      isComplete: false,
    };
    const constraints = inferConstraints(
      buildComObservation(state, south, 'normal'),
      cardService,
    );
    expect(constraints.get(east)!.voidSuits.has('♥')).toBe(true);
    expect(constraints.get(east)!.noJoker).toBe(true);
    expect(constraints.get(west)!.noJoker).toBe(false);
  });
});
