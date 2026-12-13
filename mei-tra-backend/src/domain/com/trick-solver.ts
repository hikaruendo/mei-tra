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

/** The lower and upper bound of a trick count in one number, never 0. */
const packBounds = (lower: number, upper: number): number =>
  1 + ((lower << 8) | upper);
const lowerBound = (packed: number): number => (packed - 1) >> 8;
const upperBound = (packed: number): number => (packed - 1) & 0xff;

/**
 * The bounds found so far for trick starts of one deal: the same hands, trump
 * and counting team. Sharing one table lets each choice in that deal reuse
 * what the others solved. An open-addressing hash table, because a `Map` keyed
 * by text took most of the solver's time.
 */
export class TrickTable {
  private size = 1 << 10;
  private used = 0;
  private keyLows = new Int32Array(this.size);
  private keyHighs = new Int32Array(this.size);
  /** Packed bounds, or 0 when the place is free. */
  private bounds = new Int32Array(this.size);

  /** The packed bounds of a key, or 0 when it has none yet. */
  get(keyLow: number, keyHigh: number): number {
    return this.bounds[this.find(keyLow, keyHigh)];
  }

  set(keyLow: number, keyHigh: number, packed: number): void {
    const at = this.find(keyLow, keyHigh);
    if (this.bounds[at] === 0) {
      this.used += 1;
      this.keyLows[at] = keyLow;
      this.keyHighs[at] = keyHigh;
    }
    this.bounds[at] = packed;
    if (this.used * 2 > this.size) this.grow();
  }

  /** The place of a key, or the free place where it would go. */
  private find(keyLow: number, keyHigh: number): number {
    const last = this.size - 1;
    let hash = Math.imul(keyLow, 0x9e3779b1) ^ Math.imul(keyHigh, 0x85ebca6b);
    hash ^= hash >>> 15;
    let at = hash & last;
    while (
      this.bounds[at] !== 0 &&
      (this.keyLows[at] !== keyLow || this.keyHighs[at] !== keyHigh)
    ) {
      at = (at + 1) & last;
    }
    return at;
  }

  private grow(): void {
    const { keyLows, keyHighs, bounds } = this;
    this.size *= 2;
    this.used = 0;
    this.keyLows = new Int32Array(this.size);
    this.keyHighs = new Int32Array(this.size);
    this.bounds = new Int32Array(this.size);
    bounds.forEach((packed, i) => {
      if (packed !== 0) this.set(keyLows[i], keyHighs[i], packed);
    });
  }
}

export interface SolveOptions {
  /** The solver throws SolverBudgetExceeded after this many positions. */
  maxNodes?: number;
  /** A `performance.now()` time; the solver throws SolverTimeUp after it. */
  deadline?: number;
  /** Shared between solves of one deal, for the same trump and team. */
  table?: TrickTable;
}

const CARD_INDEX = new Map(FULL_DECK.map((card, index) => [card, index]));
/** Cards whose bit goes in the first half of a table key. */
const LOW_CARDS = 30;
/** More moves than one seat can have: ten cards and the spare negri. */
const MOVES_PER_TURN = 12;

/**
 * Number of the remaining tricks (the one in progress included) that `team`
 * takes when all four seats see every hand and play their best. The legal-play
 * and winner rules mirror PlayService; the spec checks them against it.
 */
export function solveTricks(
  position: SolverPosition,
  team: Team,
  deps: SolverDeps,
  {
    maxNodes = 1_000_000,
    deadline = Infinity,
    table = new TrickTable(),
  }: SolveOptions = {},
): number {
  const { order } = position;
  const seatCount = order.length;
  const t = buildTables(position.trump, deps.cardService);
  const toIndex = (card: string): number => {
    const index = CARD_INDEX.get(card);
    if (index === undefined) throw new Error(`Unknown card ${card}`);
    return index;
  };

  const masks = new Int32Array(seatCount * 5);
  const counts = new Int8Array(seatCount);
  /** Per slot, the cards still in a hand or on the field. */
  const live = new Int32Array(5);
  // The cards in the hands, as the two halves of a table key.
  let heldLow = 0;
  let heldHigh = 0;
  const toggleHeld = (card: number): void => {
    if (card < LOW_CARDS) heldLow ^= 1 << card;
    else heldHigh ^= 1 << (card - LOW_CARDS);
  };
  let cardsLeft = position.field.cards.length;
  order.forEach((seatId, seat) => {
    for (const card of position.hands.get(seatId) ?? []) {
      const index = toIndex(card);
      masks[seat * 5 + t.slot[index]] |= 1 << t.bit[index];
      live[t.slot[index]] |= 1 << t.bit[index];
      counts[seat] += 1;
      cardsLeft += 1;
      toggleHeld(index);
    }
  });
  const ours = order.map((seatId) => position.teamOf.get(seatId) === team);
  let nodes = 0;

  const moves = new Int8Array((cardsLeft + 1) * MOVES_PER_TURN);
  const keys = new Int32Array(MOVES_PER_TURN);

  /**
   * Writes the cards one seat can play to `moves`, with equal cards searched
   * once, and returns how many. A leader's strongest cards come first. After
   * that, a follower whose partner is winning plays low, and otherwise tries
   * the cheapest card that takes the trick before low cards: alpha-beta cuts
   * sooner when likely-best cards come first.
   */
  const writeMoves = (
    from: number,
    seat: number,
    base: number,
    top: number,
    partnerWinning: boolean,
  ): number => {
    const at = seat * 5;
    const hasJoker = masks[at + JOKER_SLOT] !== 0;
    const follows = base >= 0 && masks[at + base] !== 0;
    const onlyJoker =
      hasJoker &&
      (counts[seat] === 2 || (base >= 0 && base === t.trumpSlot && !follows));

    let count = 0;
    for (let s = 0; s <= JOKER_SLOT; s++) {
      if (s !== JOKER_SLOT && (onlyJoker || (follows && s !== base))) continue;
      const mine = masks[at + s];
      // Cards on the field count too: A and Q are not equal over a played K.
      const others = live[s] & ~mine;
      let left = mine;
      while (left !== 0) {
        const b = 31 - Math.clz32(left);
        left ^= 1 << b;
        const card = t.cardAt[s * 16 + b];
        let key = 0;
        if (base >= 0) {
          const power = t.strength[card * 4 + base];
          key = partnerWinning || power > top ? power : power + 1000;
        }
        let i = count++;
        for (; i > 0 && keys[i - 1] > key; i--) {
          keys[i] = keys[i - 1];
          moves[from + i] = moves[from + i - 1];
        }
        keys[i] = key;
        moves[from + i] = card;
        // Skip the cards below it that no other card separates from it.
        const below = others & ((1 << b) - 1);
        left &= below === 0 ? 0 : (1 << (31 - Math.clz32(below))) - 1;
      }
    }
    return count;
  };

  const take = (seat: number, card: number): void => {
    masks[seat * 5 + t.slot[card]] ^= 1 << t.bit[card];
    counts[seat] -= 1;
    toggleHeld(card);
  };
  const putBack = (seat: number, card: number): void => {
    masks[seat * 5 + t.slot[card]] ^= 1 << t.bit[card];
    counts[seat] += 1;
    toggleHeld(card);
  };

  const countNode = (): void => {
    nodes += 1;
    if (nodes > maxNodes) throw new SolverBudgetExceeded();
    if ((nodes & 1023) === 0 && performance.now() > deadline) {
      throw new SolverTimeUp();
    }
  };

  /** Tricks from a trick start, exact or a bound outside alpha and beta. */
  const searchLead = (
    leader: number,
    tricks: number,
    alpha: number,
    beta: number,
    depth: number,
  ): number => {
    if (alpha >= tricks) return tricks;
    if (beta <= 0) return 0;
    const keyLow = heldLow;
    const keyHigh = (heldHigh << 2) | leader;
    let lower = 0;
    let upper = tricks;
    const found = table.get(keyLow, keyHigh);
    if (found !== 0) {
      lower = lowerBound(found);
      upper = upperBound(found);
      if (lower >= beta || lower === upper) return lower;
      if (upper <= alpha) return upper;
      alpha = Math.max(alpha, lower);
      beta = Math.min(beta, upper);
    }
    countNode();

    const maximizing = ours[leader];
    const next = (leader + 1) % seatCount;
    const from = depth * MOVES_PER_TURN;
    const count = writeMoves(from, leader, -1, -1, false);
    let best = maximizing ? -1 : tricks + 1;
    let low = alpha;
    let high = beta;
    for (let i = 0; i < count && low < high; i++) {
      const card = moves[from + i];
      const slot = t.slot[card];
      take(leader, card);
      let unfollowable = false;
      for (let base = 0; base < 4 && low < high; base++) {
        if (slot !== JOKER_SLOT) {
          if (base !== slot) continue;
        } else if ((live[base] & ~masks[leader * 5 + base]) === 0) {
          // Base suits that no other seat holds behave alike.
          if (unfollowable) continue;
          unfollowable = true;
        }
        const value = searchFollow(
          next,
          1,
          base,
          leader,
          t.strength[card * 4 + base],
          tricks,
          low,
          high,
          depth + 1,
        );
        if (maximizing) {
          if (value > best) best = value;
          if (value > low) low = value;
        } else {
          if (value < best) best = value;
          if (value < high) high = value;
        }
      }
      putBack(leader, card);
    }

    if (best <= alpha) upper = Math.min(upper, best);
    else if (best >= beta) lower = Math.max(lower, best);
    else lower = upper = best;
    table.set(keyLow, keyHigh, packBounds(lower, upper));
    return best;
  };

  const searchFollow = (
    seat: number,
    played: number,
    base: number,
    winner: number,
    top: number,
    tricks: number,
    alpha: number,
    beta: number,
    depth: number,
  ): number => {
    if (played === seatCount) {
      const won = ours[winner] ? 1 : 0;
      if (tricks === 1) return won;
      const saved0 = live[0];
      const saved1 = live[1];
      const saved2 = live[2];
      const saved3 = live[3];
      const saved4 = live[4];
      for (let s = 0; s <= JOKER_SLOT; s++) {
        let held = 0;
        for (let i = 0; i < seatCount; i++) held |= masks[i * 5 + s];
        live[s] = held;
      }
      const value =
        won + searchLead(winner, tricks - 1, alpha - won, beta - won, depth);
      live[0] = saved0;
      live[1] = saved1;
      live[2] = saved2;
      live[3] = saved3;
      live[4] = saved4;
      return value;
    }
    countNode();

    const maximizing = ours[seat];
    const next = (seat + 1) % seatCount;
    const from = depth * MOVES_PER_TURN;
    const count = writeMoves(
      from,
      seat,
      base,
      top,
      ours[winner] === maximizing,
    );
    let best = maximizing ? -1 : tricks + 1;
    for (let i = 0; i < count && alpha < beta; i++) {
      const card = moves[from + i];
      const power = t.strength[card * 4 + base];
      take(seat, card);
      const value = searchFollow(
        next,
        played + 1,
        base,
        power > top ? seat : winner,
        power > top ? power : top,
        tricks,
        alpha,
        beta,
        depth + 1,
      );
      putBack(seat, card);
      if (maximizing) {
        if (value > best) best = value;
        if (value > alpha) alpha = value;
      } else {
        if (value < best) best = value;
        if (value < beta) beta = value;
      }
    }
    return best;
  };

  const turn = order.indexOf(position.turnSeatId);
  const tricks = Math.floor(cardsLeft / seatCount);
  const fieldCards = position.field.cards.map(toIndex);
  if (fieldCards.length === 0)
    return searchLead(turn, tricks, -1, tricks + 1, 0);

  const base =
    position.field.cards[0] === 'JOKER'
      ? SUITS.indexOf(position.field.baseSuit ?? '')
      : t.slot[fieldCards[0]];
  if (base < 0) {
    throw new Error('A Joker-led field needs its base suit before solving');
  }
  let winner = -1;
  let top = -1;
  fieldCards.forEach((card, i) => {
    live[t.slot[card]] |= 1 << t.bit[card];
    const power = t.strength[card * 4 + base];
    if (power > top) {
      top = power;
      winner = order.indexOf(position.field.playedBySeatIds[i]);
    }
  });
  return searchFollow(
    turn,
    fieldCards.length,
    base,
    winner,
    top,
    tricks,
    -1,
    tricks + 1,
    0,
  );
}
