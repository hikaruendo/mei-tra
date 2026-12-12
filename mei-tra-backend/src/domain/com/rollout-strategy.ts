import type { GameMode } from '@contracts/room';
import type {
  ComBlowAction,
  IComStrategyService,
} from '../../services/interfaces/com-strategy-service.interface';
import type { ICardService } from '../../services/interfaces/card-service.interface';
import type { IPlayService } from '../../services/interfaces/play-service.interface';
import type { DomainPlayer, Field, GameState } from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';
import { FULL_DECK } from './deck';
import { TRUMP_SUIT } from './sampler';

/**
 * Plays the cards inside the deals the play search imagines. It is the rule
 * COM plus card counting: it knows which cards are gone and who showed out of
 * trumps. It reads its own hand and the played cards, never the other hands.
 */
export class RolloutStrategy implements IComStrategyService {
  constructor(
    private readonly ruleCom: IComStrategyService,
    private readonly cardService: ICardService,
    private readonly playService: IPlayService,
    private readonly mode: GameMode,
  ) {}

  chooseBlowAction(state: GameState, comPlayer: DomainPlayer): ComBlowAction {
    return this.ruleCom.chooseBlowAction(state, comPlayer);
  }

  chooseNegriCard(state: GameState, comPlayer: DomainPlayer): string {
    return this.ruleCom.chooseNegriCard(state, comPlayer);
  }

  chooseBaseSuit(state: GameState, comPlayer: DomainPlayer): string {
    return this.ruleCom.chooseBaseSuit(state, comPlayer);
  }

  choosePlayCard(state: GameState, comPlayer: DomainPlayer): string {
    const field = state.playState!.currentField!;
    const leading = field.cards.length === 0;
    const legal = this.playService.getLegalPlayCards(
      comPlayer.hand,
      leading ? null : field,
      state.blowState.currentTrump,
    );
    if (legal.length === 1) return legal[0];
    return (
      (leading
        ? this.chooseLead(state, comPlayer, legal)
        : this.chooseThirdSeatCard(state, comPlayer, field, legal)) ??
      this.ruleCom.choosePlayCard(state, comPlayer)
    );
  }

  /** Takes tricks with unbeaten plain cards, and stops drawing trumps once the opponents have none. */
  private chooseLead(
    state: GameState,
    comPlayer: DomainPlayer,
    legal: string[],
  ): string | null {
    const trumpSuit = this.trumpSuit(state);
    const plain = legal.filter(
      (card) => card !== 'JOKER' && this.suitOf(state, card) !== trumpSuit,
    );
    if (plain.length === 0) return null;

    const unseen = this.unseenCards(state, comPlayer);
    const opponentsOutOfTrumps =
      !trumpSuit ||
      !unseen.some((card) => this.suitOf(state, card) === trumpSuit) ||
      this.opponentsShowedOut(state, comPlayer, trumpSuit);
    const declarerSeatId = state.blowState.currentHighestDeclaration?.seatId;
    const defending =
      state.players.find((player) => player.seatId === declarerSeatId)?.team !==
      comPlayer.team;

    const unbeaten = plain.filter((card) =>
      this.isUnbeaten(state, card, unseen),
    );
    if (unbeaten.length > 0 && (opponentsOutOfTrumps || defending)) {
      const held = (card: string): number =>
        comPlayer.hand.filter(
          (other) => this.suitOf(state, other) === this.suitOf(state, card),
        ).length;
      return unbeaten.reduce((a, b) => (held(b) > held(a) ? b : a));
    }
    if (!trumpSuit || !opponentsOutOfTrumps) return null;
    const ruleCard = this.ruleCom.choosePlayCard(state, comPlayer);
    return this.suitOf(state, ruleCard) === trumpSuit
      ? this.weakest(state, plain)
      : null;
  }

  /**
   * With one opponent still to play, follows with a card that opponent cannot
   * beat in the base suit, or else with the strongest card that now wins. Over
   * a partner's winning card it only does the former, and only if it is beatable.
   */
  private chooseThirdSeatCard(
    state: GameState,
    comPlayer: DomainPlayer,
    field: Field,
    legal: string[],
  ): string | null {
    if (field.cards.length !== state.players.length - 2) return null;
    const trump = state.blowState.currentTrump;
    const winner = this.playService.determineFieldWinner(
      field,
      state.players,
      trump,
    );
    const baseSuit =
      field.cards[0] === 'JOKER'
        ? field.baseSuit
        : this.suitOf(state, field.cards[0]);
    if (!winner || !baseSuit) return null;

    const strength = (card: string): number =>
      this.cardService.getCardStrength(card, baseSuit, trump);
    const winningCard = field.cards.reduce((a, b) =>
      strength(b) > strength(a) ? b : a,
    );
    const following = legal.filter(
      (card) =>
        card !== 'JOKER' &&
        this.suitOf(state, card) === baseSuit &&
        strength(card) > strength(winningCard),
    );
    if (following.length === 0) return null;

    const unseen = this.unseenCards(state, comPlayer);
    const unbeaten = following.filter((card) =>
      this.isUnbeaten(state, card, unseen),
    );
    if (winner.team === comPlayer.team) {
      const partnerIsSafe =
        winningCard === 'JOKER' || this.isUnbeaten(state, winningCard, unseen);
      return partnerIsSafe || unbeaten.length === 0
        ? null
        : this.weakest(state, unbeaten);
    }
    return unbeaten.length > 0
      ? this.weakest(state, unbeaten)
      : following.reduce((a, b) => (strength(b) > strength(a) ? b : a));
  }

  private trumpSuit(state: GameState): string | null {
    const trump = state.blowState.currentTrump;
    return trump && trump !== 'tra' ? TRUMP_SUIT[trump] : null;
  }

  /** The suit a card counts in, with both trump Jacks in the trump suit; null for the Joker. */
  private suitOf(state: GameState, card: string): string | null {
    return card === 'JOKER'
      ? null
      : this.cardService.getCardSuit(card, state.blowState.currentTrump);
  }

  private unseenCards(state: GameState, comPlayer: DomainPlayer): string[] {
    const seen = new Set([
      ...comPlayer.hand,
      ...state.playState!.fields.flatMap((field) => field.cards),
      ...state.playState!.currentField!.cards,
    ]);
    return FULL_DECK.filter((card) => !seen.has(card));
  }

  /** True when no unseen card of the same suit is stronger; a ruff or the Joker can still win. */
  private isUnbeaten(
    state: GameState,
    card: string,
    unseen: string[],
  ): boolean {
    const suit = this.suitOf(state, card)!;
    const strength = (other: string): number =>
      this.cardService.getCardStrength(
        other,
        suit,
        state.blowState.currentTrump,
      );
    return !unseen.some(
      (other) =>
        this.suitOf(state, other) === suit && strength(other) > strength(card),
    );
  }

  private opponentsShowedOut(
    state: GameState,
    comPlayer: DomainPlayer,
    suit: string,
  ): boolean {
    // Pro mode accepts a missed follow, so it does not prove the suit is gone.
    if (this.mode === 'pro') return false;
    const { players } = state;
    const showedOut = new Set<SeatId>();
    for (const field of state.playState!.fields) {
      if (this.suitOf(state, field.cards[0]) !== suit) continue;
      const leader = players.findIndex(
        (player) => player.seatId === field.dealerSeatId,
      );
      field.cards.forEach((card, i) => {
        if (card !== 'JOKER' && this.suitOf(state, card) !== suit) {
          showedOut.add(players[(leader + i) % players.length].seatId);
        }
      });
    }
    return players.every(
      (player) =>
        player.team === comPlayer.team || showedOut.has(player.seatId),
    );
  }

  private weakest(state: GameState, cards: string[]): string {
    const strength = (card: string): number =>
      this.cardService.getCardStrength(
        card,
        this.suitOf(state, card)!,
        state.blowState.currentTrump,
      );
    return cards.reduce((a, b) => (strength(b) < strength(a) ? b : a));
  }
}
