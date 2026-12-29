import type { GameMode } from '@contracts/room';
import type { ComBlowAction } from '../interfaces/com-strategy-service.interface';
import type { ComPersonality } from '../../domain/com/com-personality';
import type { GameState } from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';

export interface ComSearchRequest {
  id: number;
  kind: 'play' | 'base-suit' | 'blow';
  state: GameState;
  seatId: SeatId;
  mode: GameMode;
  timeMs: number;
  /**
   * Date.now() time the answer is wanted by. A search that started late is cut
   * short to meet it, but still gets the default search time.
   */
  wantedBy: number;
  /** Date.now() time after which the caller no longer waits for the answer. */
  deadline: number;
  seed: number;
  /** How the seat leans among choices of about the same value. */
  personality: ComPersonality;
}

export interface ComSearchChoice {
  card?: string;
  baseSuit?: string;
  action?: ComBlowAction;
  /** False when the worker answered with the rule move: a seat with no choice to make, or too few deals scored in time. */
  searched: boolean;
  /** Deals the search scored; null when the decision needed no search. */
  samples: number | null;
}

export type ComSearchReply =
  | { id: number; value: ComSearchChoice }
  | { id: number; error: string };
