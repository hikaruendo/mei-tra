import { GatewayEvent } from './gateway-event.interface';
import { ComDecisionSource, TrumpType } from '../../types/game.types';

export interface DeclareBlowRequest {
  roomId: string;
  actorId: string;
  declaration: {
    trumpType: TrumpType;
    numberOfPairs: number;
  };
  /** Set by COM autoplay: which COM made the choice, for the learning log. */
  comDecisionSource?: ComDecisionSource;
}

export interface DeclareBlowResponse {
  success: boolean;
  error?: string;
  events?: GatewayEvent[];
  delayedEvents?: GatewayEvent[];
}

export interface IDeclareBlowUseCase {
  execute(request: DeclareBlowRequest): Promise<DeclareBlowResponse>;
}
