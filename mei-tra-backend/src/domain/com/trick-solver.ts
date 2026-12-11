import type { ICardService } from '../../services/interfaces/card-service.interface';
import type { IPlayService } from '../../services/interfaces/play-service.interface';
import type { Field, Team, TrumpType } from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';
import { FULL_DECK } from './deck';

const SUITS = ['♠', '♥', '♦', '♣'];
const JOKER_SLOT = 4;
const TRUMP_SUIT_INDEX: Record<TrumpType, number> = {
  tra: -1,
  zuppe: 0,
  herz: 1,
  daiya: 2,
  club: 3,
};

export interface SolverPosition {
  /** Remaining cards of every seat; cards already on `field` are not in them. */
  hands: Map<SeatId, string[]>;
  /** Seats in turn order. */
  order: SeatId[];
  teamOf: Map<SeatId, Team>;
  trump: TrumpType | null;
  /** The field in progress; empty with `dealerSeatId` = leader at a trick start. */
  field: Field;
  turnSeatId: SeatId;
}

export interface SolverDeps {
  cardService: ICardService;
  playService: IPlayService;
}

export class SolverBudgetExceeded extends Error {
  constructor() {
    super('Trick solver node budget exceeded');
  }
}

export class SolverTimeUp extends Error {
  constructor() {
    super('Trick solver ran past its deadline');
  }
}

/**
 * Card tables for one trump. A card's slot is its effective suit (0-3, the
 * secondary Jack counted in the trump suit; 4 for the Joker) and its bit is
 * its rank within that suit, so a hand is five small bit masks.
 */
interface Tables {
  slot: Int8Array;
  bit: Int8Array;
  /** strength[card * 4 + baseSuit], from CardService.getCardStrength. */
  strength: Int16Array;
  /** cardAt[slot * 16 + bit] */
  cardAt: Int16Array;
  trumpSlot: number;
}

const tablesCache = new Map<string, Tables>();

function buildTables(
  trump: TrumpType | null,
  cardService: ICardService,
): Tables {
  const cacheKey = trump ?? 'none';
  const cached = tablesCache.get(cacheKey);
  if (cached) return cached;

  const n = FULL_DECK.length;
  const slot = new Int8Array(n);
  const bit = new Int8Array(n);
  const strength = new Int16Array(n * 4);
  const cardAt = new Int16Array(5 * 16).fill(-1);
  FULL_DECK.forEach((card, index) => {
    slot[index] =
      card === 'JOKER'
        ? JOKER_SLOT
        : SUITS.indexOf(cardService.getCardSuit(card, trump));
    SUITS.forEach((suit, base) => {
      strength[index * 4 + base] = cardService.getCardStrength(
        card,
        suit,
        trump,
      );
    });
  });
  for (let s = 0; s <= JOKER_SLOT; s++) {
    const members = FULL_DECK.map((_, index) => index)
      .filter((index) => slot[index] === s)
      .sort((a, b) => strength[a * 4 + (s % 4)] - strength[b * 4 + (s % 4)]);
    members.forEach((index, position) => {
      bit[index] = position;
      cardAt[s * 16 + position] = index;
    });
  }
  const tables: Tables = {
    slot,
    bit,
    strength,
    cardAt,
    trumpSlot: trump ? TRUMP_SUIT_INDEX[trump] : -1,
  };
  tablesCache.set(cacheKey, tables);
  return tables;
}

/**
 * Number of the remaining tricks (the one in progress included) that `team`
 * takes when all four seats see every hand and play their best. The legal-play
 * and winner rules mirror PlayService; the spec checks them against it.
 */
export function solveTricks(
  position: SolverPosition,
  team: Team,
  deps: SolverDeps,
  maxNodes = 1_000_000,
  /** A `performance.now()` time; the solver throws SolverTimeUp after it. */
  deadline = Infinity,
): number {
  const { order } = position;
  const seatCount = order.length;
  const t = buildTables(position.trump, deps.cardService);
  const indexOf = new Map(FULL_DECK.map((card, index) => [card, index]));
  const toIndex = (card: string): number => {
    const index = indexOf.get(card);
    if (index === undefined) throw new Error(`Unknown card ${card}`);
    return index;
  };

  const masks = new Int32Array(seatCount * 5);
  const counts = new Int8Array(seatCount);
  order.forEach((seatId, seat) => {
    for (const card of position.hands.get(seatId) ?? []) {
      const index = toIndex(card);
      masks[seat * 5 + t.slot[index]] |= 1 << t.bit[index];
      counts[seat] += 1;
    }
  });
  const ours = order.map((seatId) => position.teamOf.get(seatId) === team);

  const fieldCards: number[] = position.field.cards.map(toIndex);
  const fieldSeats: number[] = position.field.playedBySeatIds.map((seatId) =>
    order.indexOf(seatId),
  );
  let fieldBase = -1;
  if (fieldCards.length > 0) {
    fieldBase =
      fieldCards[0] === toIndex('JOKER')
        ? SUITS.indexOf(position.field.baseSuit ?? '')
        : t.slot[fieldCards[0]];
    if (fieldBase < 0) {
      throw new Error('A Joker-led field needs its base suit before solving');
    }
  }

  const table = new Map<string, number>();
  let nodes = 0;

  const remainingTricks = (): number => {
    let cards = fieldCards.length;
    for (let seat = 0; seat < seatCount; seat++) cards += counts[seat];
    return Math.ceil(cards / seatCount);
  };

  /** Chosen cards of one seat, best first, with equal cards searched once. */
  const choices = (seat: number, base: number): number[] => {
    const at = seat * 5;
    const hasJoker = masks[at + JOKER_SLOT] !== 0;
    let allowed: number[];
    if (counts[seat] === 2 && hasJoker) {
      allowed = [JOKER_SLOT];
    } else if (base < 0) {
      allowed = [0, 1, 2, 3, JOKER_SLOT];
    } else if (masks[at + base] !== 0) {
      allowed = [base, JOKER_SLOT];
    } else if (
      hasJoker &&
      base === t.trumpSlot &&
      masks[at + t.trumpSlot] === 0
    ) {
      allowed = [JOKER_SLOT];
    } else {
      allowed = [0, 1, 2, 3, JOKER_SLOT];
    }

    const result: number[] = [];
    for (const s of allowed) {
      const mine = masks[at + s];
      if (mine === 0) continue;
      // Cards on the field count too: A and Q are not equal over a played K.
      let others = 0;
      for (let other = 0; other < seatCount; other++) {
        if (other !== seat) others |= masks[other * 5 + s];
      }
      for (const card of fieldCards) {
        if (t.slot[card] === s) others |= 1 << t.bit[card];
      }
      let previousMine = false;
      for (let b = 15; b >= 0; b--) {
        const flag = 1 << b;
        if (mine & flag) {
          if (!previousMine) result.push(t.cardAt[s * 16 + b]);
          previousMine = true;
        } else if (others & flag) {
          previousMine = false;
        }
      }
    }
    return orderMoves(seat, result);
  };

  /**
   * Alpha-beta cuts sooner when likely-best cards come first: a leader tries
   * its strongest card; a follower whose partner is winning plays low, and
   * otherwise tries the cheapest card that takes the trick before low cards.
   */
  const orderMoves = (seat: number, cards: number[]): number[] => {
    if (fieldCards.length === 0 || cards.length < 2) return cards;
    const winner = winnerSeat();
    let top = -1;
    for (const card of fieldCards) {
      top = Math.max(top, t.strength[card * 4 + fieldBase]);
    }
    const power = (card: number): number => t.strength[card * 4 + fieldBase];
    const partnerWinning = ours[winner] === ours[seat];
    return [...cards].sort((a, b) => {
      if (partnerWinning) return power(a) - power(b);
      const aWins = power(a) > top;
      const bWins = power(b) > top;
      if (aWins !== bWins) return aWins ? -1 : 1;
      return power(a) - power(b);
    });
  };

  const winnerSeat = (): number => {
    let best = -1;
    let winner = fieldSeats[0];
    for (let i = 0; i < fieldCards.length; i++) {
      const value = t.strength[fieldCards[i] * 4 + fieldBase];
      if (value > best) {
        best = value;
        winner = fieldSeats[i];
      }
    }
    return winner;
  };

  /** Base suits for a Joker lead; suits no other seat holds behave alike. */
  const jokerBases = (leader: number): number[] => {
    const result: number[] = [];
    let unfollowable = -1;
    for (let s = 0; s < 4; s++) {
      let held = 0;
      for (let other = 0; other < seatCount; other++) {
        if (other !== leader) held |= masks[other * 5 + s];
      }
      if (held !== 0) result.push(s);
      else if (unfollowable < 0) unfollowable = s;
    }
    if (unfollowable >= 0) result.push(unfollowable);
    return result;
  };

  const play = (seat: number, card: number): void => {
    masks[seat * 5 + t.slot[card]] &= ~(1 << t.bit[card]);
    counts[seat] -= 1;
    fieldCards.push(card);
    fieldSeats.push(seat);
  };
  const unplay = (seat: number, card: number): void => {
    masks[seat * 5 + t.slot[card]] |= 1 << t.bit[card];
    counts[seat] += 1;
    fieldCards.pop();
    fieldSeats.pop();
  };

  const search = (turn: number, alpha: number, beta: number): number => {
    if (fieldCards.length === seatCount) {
      const winner = winnerSeat();
      const won = ours[winner] ? 1 : 0;
      if (counts.every((count) => count === 0)) return won;
      const savedCards = fieldCards.splice(0);
      const savedSeats = fieldSeats.splice(0);
      const savedBase = fieldBase;
      fieldBase = -1;
      const value = won + search(winner, alpha - won, beta - won);
      fieldCards.push(...savedCards);
      fieldSeats.push(...savedSeats);
      fieldBase = savedBase;
      return value;
    }

    nodes += 1;
    if (nodes > maxNodes) throw new SolverBudgetExceeded();
    if ((nodes & 1023) === 0 && performance.now() > deadline) {
      throw new SolverTimeUp();
    }

    const atTrickStart = fieldCards.length === 0;
    let key = '';
    const alpha0 = alpha;
    const beta0 = beta;
    if (atTrickStart) {
      key = `${turn}:${masks.join(',')}`;
      const packed = table.get(key);
      if (packed !== undefined) {
        const lower = packed >> 8;
        const upper = packed & 0xff;
        if (lower >= beta) return lower;
        if (upper <= alpha) return upper;
        alpha = Math.max(alpha, lower);
        beta = Math.min(beta, upper);
      }
    }

    const maximizing = ours[turn];
    let best = maximizing ? -1 : remainingTricks() + 1;
    const next = (turn + 1) % seatCount;

    outer: for (const card of choices(turn, fieldBase)) {
      play(turn, card);
      const bases =
        atTrickStart && t.slot[card] === JOKER_SLOT
          ? jokerBases(turn)
          : [atTrickStart ? t.slot[card] : fieldBase];
      for (const base of bases) {
        const savedBase = fieldBase;
        fieldBase = base;
        const value = search(next, alpha, beta);
        fieldBase = savedBase;
        if (maximizing) {
          if (value > best) best = value;
          if (value > alpha) alpha = value;
        } else {
          if (value < best) best = value;
          if (value < beta) beta = value;
        }
        if (alpha >= beta) {
          unplay(turn, card);
          break outer;
        }
      }
      unplay(turn, card);
    }

    if (atTrickStart) {
      const packed = table.get(key);
      let lower = packed === undefined ? 0 : packed >> 8;
      let upper = packed === undefined ? remainingTricks() : packed & 0xff;
      if (best <= alpha0) upper = Math.min(upper, best);
      else if (best >= beta0) lower = Math.max(lower, best);
      else {
        lower = best;
        upper = best;
      }
      table.set(key, (lower << 8) | upper);
    }
    return best;
  };

  const turn = order.indexOf(position.turnSeatId);
  return search(turn, -1, remainingTricks() + 1);
}
