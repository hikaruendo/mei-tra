import type { GameMode } from '@contracts/room';
import type { ICardService } from '../../services/interfaces/card-service.interface';
import type {
  DomainPlayer,
  GameState,
  Team,
  TrumpType,
} from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';
import { FULL_DECK } from './deck';
import { TRUMP_SUIT } from './sampler';

/**
 * 定石 for leads: the standard plays a person makes whatever the hidden
 * hands are. The search cannot value them, because every deal it imagines
 * shows where the cards are, so the つよい COM plays these before searching.
 */

const SUITS = ['♠', '♥', '♦', '♣'];
const LOW_RANKS = ['5', '6', '7', '8', '9'];

/** The team that made the standing declaration, or null before one stands. */
export function declaringTeam(state: GameState): Team | null {
  const seatId = state.blowState.currentHighestDeclaration?.seatId;
  return state.players.find((player) => player.seatId === seatId)?.team ?? null;
}

export function isTrumpCard(
  card: string,
  trump: TrumpType | null,
  cardService: ICardService,
): boolean {
  if (!trump || trump === 'tra' || card === 'JOKER') return false;
  return cardService.getCardSuit(card, trump) === TRUMP_SUIT[trump];
}

/** How many finished tricks were led with a trump. */
export function completedTrumpLeads(
  state: GameState,
  cardService: ICardService,
): number {
  const trump = state.blowState.currentTrump;
  return (state.playState?.fields ?? []).filter((field) => {
    const lead = field.cards[0];
    return lead != null && isTrumpCard(lead, trump, cardService);
  }).length;
}

/**
 * キリ回し: while the declaring team has led trumps fewer than twice, its
 * trumps are the leads to choose from. Empty otherwise.
 */
export function trumpDrawLeads(
  state: GameState,
  comPlayer: DomainPlayer,
  legal: string[],
  cardService: ICardService,
): string[] {
  if (declaringTeam(state) !== comPlayer.team) return [];
  if (completedTrumpLeads(state, cardService) >= 2) return [];
  const trump = state.blowState.currentTrump;
  return legal.filter((card) => isTrumpCard(card, trump, cardService));
}

/**
 * ローゴン: in a side suit holding the K but not the A, the low cards
 * (5 to 9), led first so the K is the top card when the suit comes back.
 */
export function lowGonLeads(
  legal: string[],
  trump: TrumpType | null,
  cardService: ICardService,
): string[] {
  return sideSuits(trump).flatMap((suit) => {
    const cards = suitCards(legal, suit, trump, cardService);
    const ranks = cards.map(rankOf);
    if (!ranks.includes('K') || ranks.includes('A')) return [];
    return cards.filter((card) => LOW_RANKS.includes(rankOf(card)));
  });
}

/**
 * エースクイーン: in a side suit holding the A and the Q but not the K, lead
 * the A. Once the A and the K are both gone, the Q is the top card: lead it.
 */
export function aceQueenLead(
  state: GameState,
  legal: string[],
  cardService: ICardService,
): string | null {
  const trump = state.blowState.currentTrump;
  const played = new Set(playedCards(state));
  for (const suit of sideSuits(trump)) {
    const cards = suitCards(legal, suit, trump, cardService);
    const card = (rank: string) => cards.find((c) => rankOf(c) === rank);
    const ace = card('A');
    const queen = card('Q');
    if (!queen || card('K')) continue;
    if (ace) return ace;
    if (played.has(`A${suit}`) && played.has(`K${suit}`)) return queen;
  }
  return null;
}

/**
 * The 定石 lead for the つよい COM, or null when none applies. The order
 * follows the rule COM: the declaring team draws trumps first, until both
 * opponents have shown out of them; with one trick left to spare or three
 * cards or fewer, the search decides.
 */
export function chooseJosekiLead(
  state: GameState,
  comPlayer: DomainPlayer,
  legal: string[],
  cardService: ICardService,
  mode: GameMode,
): string | null {
  const trump = state.blowState.currentTrump;
  const strength = (card: string) =>
    card === 'JOKER'
      ? Infinity
      : cardService.getCardStrength(
          card,
          cardService.getCardSuit(card, trump),
          trump,
        );

  const trumps = opponentsOutOfTrumps(state, comPlayer, mode, cardService)
    ? []
    : trumpDrawLeads(state, comPlayer, legal, cardService);
  if (trumps.length > 0) {
    return trumps.reduce((a, b) => (strength(b) > strength(a) ? b : a));
  }
  if (needsEveryTrick(state, comPlayer) || comPlayer.hand.length <= 3) {
    return null;
  }
  // ノートラを吹いた側は探索でリードを選ぶ。ローゴンで低い札を出すと、
  // 相手がリードを取って長いスートを走る。
  if (trump === 'tra' && declaringTeam(state) === comPlayer.team) return null;

  const aceQueen = aceQueenLead(state, legal, cardService);
  if (aceQueen) return aceQueen;

  // With the A already played, the K is the top card: no reason to hold it back.
  const played = new Set(playedCards(state));
  const lowGon = lowGonLeads(legal, trump, cardService).filter((card) => {
    const suit = cardService.getCardSuit(card, trump);
    return !played.has(`A${suit}`);
  });
  return lowGon.length > 0
    ? lowGon.reduce((a, b) => (strength(b) < strength(a) ? b : a))
    : null;
}

/** True when the declaring team must win all but at most one of the tricks left. */
export function needsEveryTrick(
  state: GameState,
  comPlayer: DomainPlayer,
): boolean {
  const declaration = state.blowState.currentHighestDeclaration;
  if (!declaration || declaringTeam(state) !== comPlayer.team) return false;
  const taken = (state.playState?.fields ?? []).filter(
    (field) => field.winnerTeam === comPlayer.team,
  ).length;
  return declaration.numberOfPairs - taken >= comPlayer.hand.length - 1;
}

/** True when no trump is left outside the seat's view, or both opponents showed out of trumps. */
export function opponentsOutOfTrumps(
  state: GameState,
  comPlayer: DomainPlayer,
  mode: GameMode,
  cardService: ICardService,
): boolean {
  const trump = state.blowState.currentTrump;
  if (!trump || trump === 'tra') return true;
  return (
    !unseenCards(state, comPlayer).some((card) =>
      isTrumpCard(card, trump, cardService),
    ) ||
    opponentsShowedOut(state, comPlayer, TRUMP_SUIT[trump], mode, cardService)
  );
}

/**
 * The cards to choose a lead from: without the trumps once the opponents have
 * none, as long as a plain card is left. Those trumps win no more by being
 * led, and are the way back in when an opponent takes a trick.
 */
export function holdBackTrumps(
  state: GameState,
  comPlayer: DomainPlayer,
  legal: string[],
  cardService: ICardService,
  mode: GameMode,
): string[] {
  const trump = state.blowState.currentTrump;
  const rest = legal.filter((card) => !isTrumpCard(card, trump, cardService));
  return rest.some((card) => card !== 'JOKER') &&
    opponentsOutOfTrumps(state, comPlayer, mode, cardService)
    ? rest
    : legal;
}

/** Cards another seat may still hold: not in this hand, not played, and not the negri this seat set aside. */
export function unseenCards(
  state: GameState,
  comPlayer: DomainPlayer,
): string[] {
  const playState = state.playState;
  const ownNegri =
    playState?.negriCard && playState.negriSeatId === comPlayer.seatId
      ? [playState.negriCard]
      : [];
  const seen = new Set([...comPlayer.hand, ...playedCards(state), ...ownNegri]);
  return FULL_DECK.filter((card) => !seen.has(card));
}

/** True when both opponents failed to follow a lead of `suit`. Never in pro mode, which accepts a missed follow. */
export function opponentsShowedOut(
  state: GameState,
  comPlayer: DomainPlayer,
  suit: string,
  mode: GameMode,
  cardService: ICardService,
): boolean {
  if (mode === 'pro') return false;
  const trump = state.blowState.currentTrump;
  const suitOf = (card: string) =>
    card === 'JOKER' ? null : cardService.getCardSuit(card, trump);
  const { players } = state;
  const showedOut = new Set<SeatId>();
  for (const field of state.playState?.fields ?? []) {
    if (suitOf(field.cards[0]) !== suit) continue;
    const leader = players.findIndex(
      (player) => player.seatId === field.dealerSeatId,
    );
    field.cards.forEach((card, i) => {
      if (card !== 'JOKER' && suitOf(card) !== suit) {
        showedOut.add(players[(leader + i) % players.length].seatId);
      }
    });
  }
  return players.every(
    (player) => player.team === comPlayer.team || showedOut.has(player.seatId),
  );
}

function sideSuits(trump: TrumpType | null): string[] {
  const trumpSuit = trump ? TRUMP_SUIT[trump] : '';
  return SUITS.filter((suit) => suit !== trumpSuit);
}

function suitCards(
  cards: string[],
  suit: string,
  trump: TrumpType | null,
  cardService: ICardService,
): string[] {
  return cards.filter(
    (card) => card !== 'JOKER' && cardService.getCardSuit(card, trump) === suit,
  );
}

function playedCards(state: GameState): string[] {
  return [
    ...(state.playState?.fields ?? []).flatMap((field) => field.cards),
    ...(state.playState?.currentField?.cards ?? []),
  ];
}

function rankOf(card: string): string {
  return card.startsWith('10') ? '10' : card[0];
}
