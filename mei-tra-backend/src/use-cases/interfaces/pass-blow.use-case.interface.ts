import { ComDecisionSource } from '../../types/game.types';
import { GatewayEvent } from './gateway-event.interface';

export interface PassBlowRequest {
  roomId: string;
  actorId: string;
  /** Set by COM autoplay: which COM made the choice, for the learning log. */
  comDecisionSource?: ComDecisionSource;
}

export interface PassBlowResponse {
  success: boolean;
  error?: string;
  events?: GatewayEvent[];
  delayedEvents?: GatewayEvent[];
}

export interface IPassBlowUseCase {
  execute(request: PassBlowRequest): Promise<PassBlowResponse>;
}
