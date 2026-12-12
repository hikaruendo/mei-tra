import type { ICardService } from '../../services/interfaces/card-service.interface';
import type { TrumpType } from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';
import { FULL_DECK } from './deck';
import type { ComObservation } from './observation';
import { Random, shuffled } from './random';

export const TRUMP_SUIT: Record<TrumpType, string> = {
  tra: '',
  herz: '♥',
  daiya: '♦',
  club: '♣',
  zuppe: '♠',
};

export interface SampledDeal {
  hands: Map<SeatId, string[]>;
  /** Cards in no playable hand: the agari during the blow, the negri afterwards. */
  deadCards: string[];
  /** True when no deal fit the inferred voids and they were ignored. */
  relaxed: boolean;
}

interface SeatConstraint {
  voidSuits: Set<string>;
  noJoker: boolean;
}

const MAX_ATTEMPTS = 50;
const MAX_DECLARED_ATTEMPTS = 30;
const DECLARED_TRUMPS = 4;

/**
 * Deals the cards the observing seat cannot see to the other seats, keeping
 * each seat's hand size and the suits it has shown it no longer holds.
 */
export function sampleDeal(
  observation: ComObservation,
  cardService: ICardService,
  random: Random,
): SampledDeal {
  const known = new Set<string>(observation.hand);
  for (const field of observation.completedFields) {
    field.cards.forEach((card) => known.add(card));
  }
  observation.currentField?.cards.forEach((card) => known.add(card));
  for (const seat of observation.seats) {
    seat.revealed.forEach((card) => known.add(card));
  }
  if (observation.negriCard) known.add(observation.negriCard);

  const pool = FULL_DECK.filter((card) => !known.has(card));
  const others = observation.seats.filter(
    (seat) => seat.seatId !== observation.seatId,
  );
  const capacity = new Map(
    others.map((seat) => [seat.seatId, seat.handCount - seat.revealed.length]),
  );
  const deadCapacity =
    pool.length - [...capacity.values()].reduce((sum, n) => sum + n, 0);
  if (deadCapacity < 0 || [...capacity.values()].some((n) => n < 0)) {
    throw new Error('Observation hand counts exceed the unseen cards');
  }

  const constraints = inferConstraints(observation, cardService);
  for (let attempt = 0; attempt < MAX_ATTEMPTS * 2; attempt++) {
    const relaxed = attempt >= MAX_ATTEMPTS;
    const deal = tryDeal(
      pool,
      capacity,
      deadCapacity,
      relaxed ? new Map<SeatId, SeatConstraint>() : constraints,
      observation.trump,
      cardService,
      random,
    );
    if (deal) {
      const hands = new Map<SeatId, string[]>();
      for (const seat of observation.seats) {
        hands.set(
          seat.seatId,
          seat.seatId === observation.seatId
            ? [...observation.hand]
            : [...seat.revealed, ...(deal.hands.get(seat.seatId) ?? [])],
        );
      }
      return { hands, deadCards: deal.dead, relaxed };
    }
  }
  throw new Error('Could not sample a deal for the observation');
}

/**
 * A deal for the blow phase: the other seats that declared a suit hold at
 * least four trumps of it, the Joker included. Keeps the last deal when none
 * of 30 fits, because a seat can declare a suit it is short in.
 */
export function sampleBlowDeal(
  observation: ComObservation,
  cardService: ICardService,
  random: Random,
): SampledDeal {
  const declared = observation.declarations.filter(
    (declaration) =>
      declaration.seatId !== observation.seatId &&
      declaration.trumpType !== 'tra',
  );
  const fits = (deal: SampledDeal): boolean =>
    declared.every(({ seatId, trumpType }) => {
      const trumps = deal.hands
        .get(seatId)!
        .filter(
          (card) =>
            card === 'JOKER' ||
            cardService.getCardSuit(card, trumpType) === TRUMP_SUIT[trumpType],
        );
      return trumps.length >= DECLARED_TRUMPS;
    });
  let deal = sampleDeal(observation, cardService, random);
  for (let i = 1; i < MAX_DECLARED_ATTEMPTS && !fits(deal); i++) {
    deal = sampleDeal(observation, cardService, random);
  }
  return deal;
}

function tryDeal(
  pool: string[],
  capacity: Map<SeatId, number>,
  deadCapacity: number,
  constraints: Map<SeatId, SeatConstraint>,
  trump: TrumpType | null,
  cardService: ICardService,
  random: Random,
): { hands: Map<SeatId, string[]>; dead: string[] } | null {
  const remaining = new Map(capacity);
  let deadLeft = deadCapacity;
  const hands = new Map<SeatId, string[]>(
    [...capacity.keys()].map((seatId) => [seatId, []]),
  );
  const dead: string[] = [];

  const canHold = (seatId: SeatId, card: string): boolean => {
    const constraint = constraints.get(seatId);
    if (!constraint) return true;
    if (card === 'JOKER') return !constraint.noJoker;
    return !constraint.voidSuits.has(cardService.getCardSuit(card, trump));
  };
  const options = (card: string): SeatId[] =>
    [...capacity.keys()].filter((seatId) => canHold(seatId, card));

  // Place the most constrained cards first so they still find a seat.
  const order = shuffled(pool, random).sort(
    (a, b) => options(a).length - options(b).length,
  );
  for (const card of order) {
    const seats = options(card).filter((seatId) => remaining.get(seatId)! > 0);
    const total =
      seats.reduce((sum, seatId) => sum + remaining.get(seatId)!, 0) + deadLeft;
    if (total === 0) return null;
    let pick = random() * total;
    let placed = false;
    for (const seatId of seats) {
      pick -= remaining.get(seatId)!;
      if (pick < 0) {
        hands.get(seatId)!.push(card);
        remaining.set(seatId, remaining.get(seatId)! - 1);
        placed = true;
        break;
      }
    }
    if (!placed) {
      dead.push(card);
      deadLeft -= 1;
    }
  }
  return { hands, dead };
}

/**
 * Reads the plays for suits a seat cannot hold: failing to follow the base
 * suit shows a void, and the forced-Joker rules show the Joker is elsewhere.
 * Joker-led completed fields keep no base suit, so they are skipped.
 */
export function inferConstraints(
  observation: ComObservation,
  cardService: ICardService,
): Map<SeatId, SeatConstraint> {
  const trump = observation.trump;
  const trumpSuit = trump ? TRUMP_SUIT[trump] : '';
  const constraints = new Map<SeatId, SeatConstraint>(
    observation.seats.map((seat) => [
      seat.seatId,
      { voidSuits: new Set<string>(), noJoker: false },
    ]),
  );
  // A declarer who has not set the negri aside holds one card more than the
  // count below assumes, so the two-card Joker rule cannot be read for it.
  const negriPendingSeat =
    observation.phase === 'play' && observation.negriSeatId === null
      ? (observation.highestDeclaration?.seatId ?? null)
      : null;

  const plays: Array<{ seatId: SeatId; card: string; baseSuit: string }> = [];
  const fields = [
    ...observation.completedFields.map((field) => ({
      cards: field.cards,
      seatIds: fieldSeatOrder(observation, field.dealerSeatId),
      baseSuit: undefined as string | undefined,
    })),
    ...(observation.currentField
      ? [
          {
            cards: observation.currentField.cards,
            seatIds: observation.currentField.playedBySeatIds,
            baseSuit: observation.currentField.baseSuit,
          },
        ]
      : []),
  ];
  readKingUnderPartnersAce(observation, fields, constraints, cardService);
  // Pro mode accepts illegal plays (reported later as chombo), so a missed
  // follow there proves nothing.
  if (observation.mode === 'pro') return constraints;

  for (const field of fields) {
    const lead = field.cards[0];
    if (lead === undefined) continue;
    const baseSuit =
      lead === 'JOKER'
        ? field.baseSuit
        : cardService.getCardSuit(lead, trump, field.baseSuit);
    field.cards.forEach((card, index) => {
      plays.push({
        seatId: field.seatIds[index],
        card,
        baseSuit: index === 0 ? '' : (baseSuit ?? ''),
      });
    });
  }

  const playsLeft = new Map<SeatId, number>();
  for (const play of plays) {
    playsLeft.set(play.seatId, (playsLeft.get(play.seatId) ?? 0) + 1);
  }
  const handCount = new Map(
    observation.seats.map((seat) => [seat.seatId, seat.handCount]),
  );

  for (const play of plays) {
    const left = playsLeft.get(play.seatId)!;
    const cardsHeld = (handCount.get(play.seatId) ?? 0) + left;
    playsLeft.set(play.seatId, left - 1);
    const constraint = constraints.get(play.seatId);
    if (!constraint || play.card === 'JOKER') continue;

    if (cardsHeld === 2 && play.seatId !== negriPendingSeat) {
      constraint.noJoker = true;
    }
    if (!play.baseSuit) continue;
    if (
      cardService.getCardSuit(play.card, trump, play.baseSuit) === play.baseSuit
    ) {
      continue;
    }
    constraint.voidSuits.add(play.baseSuit);
    if (play.baseSuit === trumpSuit) constraint.noJoker = true;
  }
  return constraints;
}

/**
 * While a teammate's side-suit A is still winning, a player keeps the K unless
 * it is the last card of that suit, so playing the K shows the suit is gone.
 * The K follows the suit, so this holds in pro mode too.
 */
function readKingUnderPartnersAce(
  observation: ComObservation,
  fields: Array<{ cards: string[]; seatIds: SeatId[] }>,
  constraints: Map<SeatId, SeatConstraint>,
  cardService: ICardService,
): void {
  const trump = observation.trump;
  const trumpSuit = trump ? TRUMP_SUIT[trump] : '';
  const teamOf = new Map(
    observation.seats.map((seat) => [seat.seatId, seat.team]),
  );
  for (const field of fields) {
    const lead = field.cards[0];
    if (!lead || lead === 'JOKER' || !lead.startsWith('A')) continue;
    const suit = cardService.getCardSuit(lead, trump);
    if (suit === trumpSuit || lead !== `A${suit}`) continue;
    const leaderTeam = teamOf.get(field.seatIds[0]);
    field.cards.forEach((card, index) => {
      const seatId = field.seatIds[index];
      if (index === 0 || card !== `K${suit}`) return;
      if (teamOf.get(seatId) !== leaderTeam) return;
      const beaten = field.cards
        .slice(1, index)
        .some(
          (other) =>
            other === 'JOKER' ||
            cardService.getCardSuit(other, trump) === trumpSuit,
        );
      if (beaten) return;
      constraints.get(seatId)?.voidSuits.add(suit);
    });
  }
}

/** Completed fields keep the leader, not the play order, so rebuild it. */
function fieldSeatOrder(
  observation: ComObservation,
  leaderSeatId: SeatId,
): SeatId[] {
  const order = observation.seats.map((seat) => seat.seatId);
  const start = order.indexOf(leaderSeatId);
  return order.map((_, i) => order[(start + i) % order.length]);
}
