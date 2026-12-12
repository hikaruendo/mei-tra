import { ComDecisionSource } from '../../types/game.types';
import { GatewayEvent } from './gateway-event.interface';

export interface SelectNegriRequest {
  roomId: string;
  actorId: string;
  card: string;
  /** Set by COM autoplay: which COM made the choice, for the learning log. */
  comDecisionSource?: ComDecisionSource;
}

export interface SelectNegriResponse {
  success: boolean;
  error?: string;
  events?: GatewayEvent[];
}

export interface ISelectNegriUseCase {
  execute(request: SelectNegriRequest): Promise<SelectNegriResponse>;
}
