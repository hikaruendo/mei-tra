import { CardService } from '../../services/card.service';
import { PlayService } from '../../services/play.service';
import type {
  DomainPlayer,
  Field,
  Team,
  TrumpType,
} from '../../types/game.types';
import { asSeatId, SeatId } from '../../types/identity.types';
import { seededRandom, shuffled } from './random';
import { FULL_DECK } from './deck';
import { solveTricks, SolverPosition, TrickTable } from './trick-solver';

const cardService = new CardService();
const playService = new PlayService(cardService);
const deps = { cardService, playService };
const seats = ['s0', 's1', 's2', 's3'].map(asSeatId);
const SUITS = ['♠', '♥', '♦', '♣'];
const teamOf = new Map<SeatId, Team>(seats.map((s, i) => [s, (i % 2) as Team]));
const players = seats.map(
  (seatId) =>
    ({ seatId, team: teamOf.get(seatId), hand: [] }) as unknown as DomainPlayer,
);

function emptyField(leader: SeatId): Field {
  return {
    cards: [],
    playedBySeatIds: [],
    baseCard: '',
    dealerSeatId: leader,
    isComplete: false,
  };
}

/** The position where the seat after the last card, or the leader, is to play. */
function positionOf(
  hands: Map<SeatId, string[]>,
  trump: TrumpType,
  field: Field,
): SolverPosition {
  const last = field.playedBySeatIds.at(-1);
  return {
    hands,
    order: seats,
    teamOf,
    trump,
    field,
    turnSeatId: last
      ? seats[(seats.indexOf(last) + 1) % 4]
      : field.dealerSeatId,
  };
}

/** The same position after the seat to play has put down one card. */
function afterPlay(
  { hands, trump, field, turnSeatId }: SolverPosition,
  card: string,
  baseSuit = field.baseSuit,
): SolverPosition {
  return positionOf(
    new Map([
      ...hands,
      [turnSeatId, hands.get(turnSeatId)!.filter((held) => held !== card)],
    ]),
    trump!,
    {
      ...field,
      cards: [...field.cards, card],
      playedBySeatIds: [...field.playedBySeatIds, turnSeatId],
      baseCard: field.baseCard || card,
      baseSuit,
    },
  );
}

/** Plain minimax over every legal card, using the server's own winner rule. */
function bruteForce(
  hands: Map<SeatId, string[]>,
  trump: TrumpType,
  team: Team,
  turn: SeatId,
  field: Field,
): number {
  if (field.cards.length === 4) {
    const winner = playService.determineFieldWinner(field, players, trump)!;
    const won = winner.team === team ? 1 : 0;
    if ([...hands.values()].some((h) => h.length === 0)) return won;
    return (
      won +
      bruteForce(hands, trump, team, winner.seatId, emptyField(winner.seatId))
    );
  }
  const hand = hands.get(turn)!;
  const legal = playService.getLegalPlayCards(
    hand,
    field.cards.length === 0 ? null : field,
    trump,
  );
  const next = seats[(seats.indexOf(turn) + 1) % 4];
  const values: number[] = [];
  for (const card of legal) {
    hands.set(
      turn,
      hand.filter((c) => c !== card),
    );
    const played: Field = {
      ...field,
      cards: [...field.cards, card],
      playedBySeatIds: [...field.playedBySeatIds, turn],
      baseCard: field.cards.length === 0 ? card : field.baseCard,
    };
    const branches =
      field.cards.length === 0 && card === 'JOKER'
        ? ['♠', '♥', '♦', '♣'].map((baseSuit) => ({ ...played, baseSuit }))
        : [played];
    for (const branch of branches) {
      values.push(bruteForce(hands, trump, team, next, branch));
    }
    hands.set(turn, hand);
  }
  return teamOf.get(turn) === team ? Math.max(...values) : Math.min(...values);
}

describe('solveTricks', () => {
  const trumps: TrumpType[] = ['herz', 'daiya', 'club', 'zuppe', 'tra'];

  it('matches plain minimax on random three-trick endings', () => {
    const random = seededRandom(7);
    for (let i = 0; i < 60; i++) {
      const deck = shuffled(FULL_DECK, random);
      const hands = new Map(
        seats.map((s, j) => [s, deck.slice(j * 3, j * 3 + 3)]),
      );
      const trump = trumps[i % trumps.length];
      const leader = seats[i % 4];
      const position = positionOf(hands, trump, emptyField(leader));
      const expected = bruteForce(
        new Map([...hands].map(([s, h]) => [s, [...h]])),
        trump,
        0,
        leader,
        emptyField(leader),
      );
      expect(solveTricks(position, 0, deps)).toBe(expected);
    }
  });

  it('matches plain minimax when the declarer still holds the negri', () => {
    const random = seededRandom(23);
    for (let i = 0; i < 40; i++) {
      const deck = shuffled(FULL_DECK, random);
      const hands = new Map(
        seats.map((s, j) => [s, deck.slice(j * 3, j * 3 + 3)]),
      );
      const declarer = seats[(i >> 2) % 4];
      hands.get(declarer)!.push(deck[12]);
      const trump = trumps[i % trumps.length];
      const leader = seats[i % 4];
      const position = positionOf(hands, trump, emptyField(leader));
      const expected = bruteForce(
        new Map([...hands].map(([s, h]) => [s, [...h]])),
        trump,
        0,
        leader,
        emptyField(leader),
      );
      expect(solveTricks(position, 0, deps)).toBe(expected);
    }
  });

  it('searches every card of a position whose bounds in the table leave one answer', () => {
    const hands = new Map<SeatId, string[]>([
      [seats[0], ['K♦', 'K♥', 'Q♥', 'Q♣']],
      [seats[1], ['10♣', 'A♦', '5♠', '8♦']],
      [seats[2], ['8♠', 'Q♦', '10♠', '6♣']],
      [seats[3], ['5♥', '7♠', 'J♠', '9♣']],
    ]);
    const position = positionOf(hands, 'tra', emptyField(seats[3]));
    expect(solveTricks(position, 0, deps)).toBe(3);
  });

  it('gives the same answer for every lead of a deal when they share a table', () => {
    const random = seededRandom(31);
    for (let i = 0; i < 20; i++) {
      const deck = shuffled(FULL_DECK, random);
      const hands = new Map(
        seats.map((s, j) => [s, deck.slice(j * 5, j * 5 + 5)]),
      );
      const leader = seats[i % 4];
      const start = positionOf(
        hands,
        trumps[i % trumps.length],
        emptyField(leader),
      );
      const table = new TrickTable();
      for (const card of hands.get(leader)!) {
        for (const baseSuit of card === 'JOKER' ? SUITS : [undefined]) {
          const position = afterPlay(start, card, baseSuit);
          expect(solveTricks(position, 0, deps, { table })).toBe(
            solveTricks(position, 0, deps),
          );
        }
      }
    }
  });

  it.each([
    ['second', 1],
    ['third', 2],
    ['last', 3],
  ])(
    'matches plain minimax for every card of the %s seat when they share a table',
    (_seat, played) => {
      const random = seededRandom(37 + played);
      for (let i = 0; i < 20; i++) {
        const deck = shuffled(FULL_DECK, random);
        // In every fourth deal the first seat leads the Joker.
        if (i % 4 === 0) {
          deck.splice(deck.indexOf('JOKER'), 1);
          deck.unshift('JOKER');
        }
        const hands = new Map(
          seats.map((s, j) => [s, deck.slice(j * 4, j * 4 + 4)]),
        );
        // In half of the deals the declarer still holds the negri.
        if (i % 2 === 0) hands.get(seats[(i >> 1) % 4])!.push(deck[16]);
        const trump = trumps[i % trumps.length];
        const legalCards = ({ hands, field, turnSeatId }: SolverPosition) =>
          playService.getLegalPlayCards(hands.get(turnSeatId)!, field, trump);

        let position = positionOf(hands, trump, emptyField(seats[i % 4]));
        for (let j = 0; j < played; j++) {
          const card = legalCards(position)[0];
          const baseSuit =
            j === 0 && card === 'JOKER' ? SUITS[(i >> 2) % 4] : undefined;
          position = afterPlay(position, card, baseSuit);
        }

        const table = new TrickTable();
        for (const card of legalCards(position)) {
          const after = afterPlay(position, card);
          expect(solveTricks(after, 0, deps, { table })).toBe(
            bruteForce(
              new Map(after.hands),
              trump,
              0,
              after.turnSeatId,
              after.field,
            ),
          );
        }
      }
    },
  );

  it('counts the trick in progress', () => {
    const hands = new Map<SeatId, string[]>([
      [seats[0], ['5♠']],
      [seats[1], ['6♠']],
      [seats[2], ['A♠']],
      [seats[3], []],
    ]);
    const field: Field = {
      cards: ['K♠'],
      playedBySeatIds: [seats[3]],
      baseCard: 'K♠',
      dealerSeatId: seats[3],
      isComplete: false,
    };
    const position = positionOf(hands, 'herz', field);
    expect(solveTricks(position, 0, deps)).toBe(1);
  });

  it('matches plain minimax on four-trick endings with a trick in progress', () => {
    const random = seededRandom(19);
    for (let i = 0; i < 20; i++) {
      const deck = shuffled(FULL_DECK, random);
      const leader = seats[i % 4];
      const hands = new Map(
        seats.map((s, j) => [s, deck.slice(j * 4, j * 4 + 4)]),
      );
      const leadCard = hands.get(leader)!.find((card) => card !== 'JOKER')!;
      hands.set(
        leader,
        hands.get(leader)!.filter((card) => card !== leadCard),
      );
      const field: Field = {
        cards: [leadCard],
        playedBySeatIds: [leader],
        baseCard: leadCard,
        dealerSeatId: leader,
        isComplete: false,
      };
      const trump = trumps[i % trumps.length];
      const next = seats[(seats.indexOf(leader) + 1) % 4];
      const expected = bruteForce(
        new Map([...hands].map(([s, h]) => [s, [...h]])),
        trump,
        1,
        next,
        field,
      );
      const position = positionOf(hands, trump, field);
      expect(solveTricks(position, 1, deps)).toBe(expected);
    }
  });

  it.each([
    ['takes', 'A♠', 1],
    ['loses', '5♠', 0],
  ])(
    'leaves the spare card of a declarer without a negri unplayed when their team %s the last trick',
    (_result, declarerCard, expected) => {
      const position: SolverPosition = {
        hands: new Map<SeatId, string[]>([
          [seats[0], [declarerCard, '5♦']],
          [seats[1], ['K♠']],
          [seats[2], ['6♠']],
          [seats[3], ['7♠']],
        ]),
        order: seats,
        teamOf,
        trump: 'herz',
        field: emptyField(seats[1]),
        turnSeatId: seats[1],
      };
      expect(solveTricks(position, 0, deps)).toBe(expected);
    },
  );

  it('solves seven-trick deals within the default node budget', () => {
    const random = seededRandom(11);
    for (let i = 0; i < 10; i++) {
      const deck = shuffled(FULL_DECK, random);
      const hands = new Map(
        seats.map((s, j) => [s, deck.slice(j * 7, j * 7 + 7)]),
      );
      const position = positionOf(
        hands,
        trumps[i % trumps.length],
        emptyField(seats[0]),
      );
      const tricks = solveTricks(position, 0, deps);
      expect(tricks).toBeGreaterThanOrEqual(0);
      expect(tricks).toBeLessThanOrEqual(7);
    }
  });
});
