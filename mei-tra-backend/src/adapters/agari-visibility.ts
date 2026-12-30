import type { GameState } from '../types/game.types';

/** The declarer sees the Agari until a Negri, an open, or a card is played. */
export function canShowAgari(
  state: Pick<GameState, 'gamePhase' | 'playState'>,
): boolean {
  const play = state.playState;
  return (
    state.gamePhase === 'play' &&
    !play?.negriCard &&
    !play?.openDeclared &&
    !play?.fields?.length &&
    !play?.currentField?.cards.length
  );
}
