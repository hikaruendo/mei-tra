import type { DomainPlayer, GameState } from '../types/game.types';
import { resolveCurrentPlayerIndex, setCurrentSeat } from './current-turn';

function hasActed(state: GameState, player: DomainPlayer): boolean {
  return (
    player.isPasser ||
    state.blowState.declarations.some((d) => d.seatId === player.seatId) ||
    (state.blowState.actionHistory ?? []).some(
      (a) => a.seatId === player.seatId,
    )
  );
}

/** Roster changes must not return a declaration turn to someone who acted. */
export function advanceBlowTurnPastActedPlayer(state: GameState): void {
  if (
    state.gamePhase !== 'blow' ||
    state.gameOver ||
    state.players.length === 0
  )
    return;
  const currentIndex = resolveCurrentPlayerIndex(state);
  const current = state.players[currentIndex];
  if (!current || !hasActed(state, current)) return;
  for (let offset = 1; offset < state.players.length; offset++) {
    const candidate =
      state.players[(currentIndex + offset) % state.players.length];
    if (!hasActed(state, candidate)) {
      setCurrentSeat(state, candidate.seatId);
      return;
    }
  }
}
