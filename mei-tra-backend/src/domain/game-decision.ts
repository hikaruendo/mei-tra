import type {
  ComDecisionSource,
  DomainPlayer,
  GameDecision,
  GameState,
} from '../types/game.types';
import { asSeatId } from '../types/identity.types';

export const COM_DECISION_SOURCE: ComDecisionSource = {
  level: 'normal',
  engine: 'rule',
  version: '1',
};

export const SEARCH_COM_DECISION_SOURCE: ComDecisionSource = {
  level: 'strong',
  engine: 'search',
  version: '1',
};

/** A つよい COM decision made by a rule the ふつう COM does not have. */
export const STRONG_RULE_COM_DECISION_SOURCE: ComDecisionSource = {
  level: 'strong',
  engine: 'rule',
  version: '1',
};

export function recordDecision(
  state: GameState,
  player: Pick<DomainPlayer, 'seatId' | 'isCOM'>,
  decision: Omit<GameDecision, 'seatId' | 'com'>,
  comSource: ComDecisionSource = COM_DECISION_SOURCE,
): void {
  state.lastAction = {
    seatId: asSeatId(player.seatId),
    ...decision,
    ...(player.isCOM ? { com: { ...comSource } } : {}),
  };
}
