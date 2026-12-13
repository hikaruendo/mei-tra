import { GatewayEvent } from './gateway-event.interface';
import { CompleteFieldTrigger } from './play-card.use-case.interface';
import type { SeatId } from '../../types/identity.types';

export interface ComAutoPlayRequest {
  roomId: string;
}

/**
 * A COM revealed a broken hand and the redeal owes the table the reveal delay,
 * exactly as it does for a player. The caller owns the timer.
 */
export interface BrokenHandRevealTrigger {
  followUp: {
    roomId: string;
    seatId: SeatId;
    handSnapshot?: string[];
  };
  delayMs: number;
}

export interface ComAutoPlayResponse {
  success: boolean;
  events: GatewayEvent[];
  delayedEvents?: GatewayEvent[];
  completeFieldTrigger?: CompleteFieldTrigger;
  brokenHandRevealTrigger?: BrokenHandRevealTrigger;
  shouldContinue: boolean;
  error?: string;
}

export interface PrepareComTurnRequest {
  roomId: string;
  /** How long the caller waits before it runs the turn. */
  waitMs: number;
}

export interface IComAutoPlayUseCase {
  /**
   * Starts the next COM turn's search during the wait before that turn. It
   * changes no game state, so it runs outside the room's action queue.
   */
  prepare(request: PrepareComTurnRequest): Promise<void>;
  execute(request: ComAutoPlayRequest): Promise<ComAutoPlayResponse>;
}
