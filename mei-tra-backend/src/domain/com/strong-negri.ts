import type { ICardService } from '../../services/interfaces/card-service.interface';
import type { TrumpType } from '../../types/game.types';

/**
 * The つよい COM's negri. The rule COM keeps every Jack, but outside the trump
 * suit a Jack loses to Q, K and A, so the weakest of such Jacks and the rule
 * COM's choice is set aside.
 */
export function chooseStrongNegri(
  hand: readonly string[],
  ruleChoice: string,
  trump: TrumpType | null,
  cardService: ICardService,
): string {
  const strength = (card: string): number =>
    cardService.getCardStrength(
      card,
      cardService.getCardSuit(card, trump),
      trump,
    );
  return hand
    .filter((card) => card.startsWith('J') && card !== 'JOKER')
    .reduce(
      (weakest, jack) => (strength(jack) < strength(weakest) ? jack : weakest),
      ruleChoice,
    );
}
