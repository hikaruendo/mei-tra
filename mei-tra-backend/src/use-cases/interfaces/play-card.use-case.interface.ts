import { GatewayEvent } from './gateway-event.interface';
import {
  ComDecisionSource,
  Field,
  FieldIdentity,
} from '../../types/game.types';
import type { PlayCardPayload, UpdateTurnPayload } from '@contracts/game';
import type { CardPlayedPayload, HandUpdatedPayload } from '@contracts/game';

export interface PlayCardRequest extends PlayCardPayload {
  actorId: string;
  /** Set by COM autoplay: which COM chose the card, for the learning log. */
  comDecisionSource?: ComDecisionSource;
}

export type PlayCardGatewayEvent =
  | GatewayEvent<CardPlayedPayload, 'card-played'>
  | GatewayEvent<HandUpdatedPayload, 'hand-updated'>
  | GatewayEvent<UpdateTurnPayload, 'update-turn'>;

export interface CompleteFieldTrigger {
  roomId: string;
  delayMs: number;
  field: Field;
  fieldIdentity: FieldIdentity;
  initiatingActorId?: string;
}

export interface PlayCardResponse {
  success: boolean;
  error?: string;
  events?: PlayCardGatewayEvent[];
  delayedEvents?: GatewayEvent[];
  completeFieldTrigger?: CompleteFieldTrigger;
}

export interface IPlayCardUseCase {
  execute(request: PlayCardRequest): Promise<PlayCardResponse>;
}
