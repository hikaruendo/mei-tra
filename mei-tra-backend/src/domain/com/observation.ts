import type { GameMode } from '@contracts/room';
import type {
  BlowAction,
  BlowDeclaration,
  CompletedField,
  Field,
  GamePhase,
  GameState,
  Team,
  TrumpType,
} from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';

export interface ObservedSeat {
  seatId: SeatId;
  team: Team;
  handCount: number;
  /** Cards of this seat's hand that everyone can see (broken-hand or open reveal). */
  revealed: string[];
}

/**
 * Everything the human in one seat can know. Other seats' cards appear only
 * when the table has revealed them, so a COM deciding from this cannot peek.
 */
export interface ComObservation {
  seatId: SeatId;
  team: Team;
  mode: GameMode;
  phase: GamePhase;
  hand: string[];
  /** In turn order. */
  seats: ObservedSeat[];
  currentSeatId: SeatId | null;
  trump: TrumpType | null;
  declarations: BlowDeclaration[];
  blowActions: BlowAction[];
  highestDeclaration: BlowDeclaration | null;
  currentField: Field | null;
  completedFields: CompletedField[];
  negriSeatId: SeatId | null;
  /** Known only to the seat that set the negri aside. */
  negriCard: string | null;
  teamScores: Record<Team, number>;
  pointsToWin: number;
  roundNumber: number;
}

export function buildComObservation(
  state: GameState,
  seatId: SeatId,
  mode: GameMode,
): ComObservation {
  const self = state.players.find((player) => player.seatId === seatId);
  if (!self) {
    throw new Error(`Seat ${seatId} is not in the game`);
  }

  const revealedHands = state.playState?.revealedHands ?? {};
  const negriSeatId = state.playState?.negriSeatId ?? null;
  const currentField = state.playState?.currentField ?? null;

  return {
    seatId,
    team: self.team,
    mode,
    phase: state.gamePhase,
    hand: [...self.hand],
    seats: state.players.map((player) => ({
      seatId: player.seatId,
      team: player.team,
      handCount: player.hand.length,
      revealed:
        player.seatId === seatId
          ? []
          : [...(revealedHands[player.seatId] ?? [])],
    })),
    currentSeatId: state.currentSeatId ?? null,
    trump: state.blowState.currentTrump,
    declarations: state.blowState.declarations.map((d) => ({ ...d })),
    blowActions: state.blowState.actionHistory.map((a) => ({ ...a })),
    highestDeclaration: state.blowState.currentHighestDeclaration
      ? { ...state.blowState.currentHighestDeclaration }
      : null,
    currentField: currentField
      ? {
          ...currentField,
          cards: [...currentField.cards],
          playedBySeatIds: [...currentField.playedBySeatIds],
        }
      : null,
    completedFields: (state.playState?.fields ?? []).map((field) => ({
      ...field,
      cards: [...field.cards],
    })),
    negriSeatId,
    negriCard:
      negriSeatId === seatId ? (state.playState?.negriCard ?? null) : null,
    teamScores: {
      0: state.teamScores[0]?.total ?? 0,
      1: state.teamScores[1]?.total ?? 0,
    },
    pointsToWin: state.pointsToWin,
    roundNumber: state.roundNumber,
  };
}
