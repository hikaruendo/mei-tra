import type { IPlayService } from '../../services/interfaces/play-service.interface';
import type { GameState } from '../../types/game.types';

/**
 * The state the table reaches when the completed field on it is settled: the
 * winner holds the lead of an empty field. Returns null when no field is
 * waiting to be settled. `state` itself is not changed.
 */
export function stateAfterFieldSettles(
  state: GameState,
  playService: IPlayService,
): GameState | null {
  const playState = state.playState;
  const field = playState?.currentField;
  if (
    !playState ||
    !field?.isComplete ||
    field.cards.length !== state.players.length
  ) {
    return null;
  }
  const winner = playService.determineFieldWinner(
    field,
    state.players,
    state.blowState.currentTrump,
  );
  if (!winner) return null;
  return {
    ...state,
    currentSeatId: winner.seatId,
    playState: {
      ...playState,
      fields: [
        ...playState.fields,
        {
          cards: [...field.cards],
          winnerSeatId: winner.seatId,
          winnerTeam: winner.team,
          dealerSeatId: field.dealerSeatId,
        },
      ],
      currentField: {
        cards: [],
        playedBySeatIds: [],
        baseCard: '',
        dealerSeatId: winner.seatId,
        isComplete: false,
      },
    },
  };
}
