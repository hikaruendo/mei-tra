import type { GameMode } from '@contracts/room';
import type { GameState } from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';

export interface ComSearchRequest {
  id: number;
  kind: 'play' | 'base-suit';
  state: GameState;
  seatId: SeatId;
  mode: GameMode;
  timeMs: number;
  seed: number;
}

export type ComSearchReply =
  | { id: number; value: string }
  | { id: number; error: string };
