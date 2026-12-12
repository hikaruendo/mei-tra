import type { ICardService } from '../../services/interfaces/card-service.interface';
import type { IComStrategyService } from '../../services/interfaces/com-strategy-service.interface';
import type { DomainPlayer, GameState } from '../../types/game.types';

/**
 * The つよい COM's negri. The rule COM keeps every Jack, but outside the trump
 * suit a Jack loses to Q, K and A, so the weakest of such Jacks and the rule
 * COM's choice is set aside.
 */
export function chooseStrongNegri(
  state: GameState,
  comPlayer: DomainPlayer,
  ruleCom: Pick<IComStrategyService, 'chooseNegriCard'>,
  cardService: ICardService,
): string {
  const trump = state.blowState.currentTrump;
  const strength = (card: string): number =>
    cardService.getCardStrength(
      card,
      cardService.getCardSuit(card, trump),
      trump,
    );
  return comPlayer.hand
    .filter((card) => card.startsWith('J') && card !== 'JOKER')
    .reduce(
      (weakest, jack) => (strength(jack) < strength(weakest) ? jack : weakest),
      ruleCom.chooseNegriCard(state, comPlayer),
    );
}
