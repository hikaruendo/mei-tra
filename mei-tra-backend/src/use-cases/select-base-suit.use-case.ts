import { recordDecision } from '../domain/game-decision';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ISelectBaseSuitUseCase,
  SelectBaseSuitRequest,
  SelectBaseSuitResponse,
} from './interfaces/select-base-suit.use-case.interface';
import { IRoomService } from '../services/interfaces/room-service.interface';
import { GatewayEvent } from './interfaces/gateway-event.interface';
import { resolvePlayerByActorId } from './helpers/player-resolution.helper';
import { resolveCurrentPlayer } from '../domain/current-turn';
import { awaitsBaseSuitFrom } from '../domain/base-suit';

@Injectable()
export class SelectBaseSuitUseCase implements ISelectBaseSuitUseCase {
  private readonly logger = new Logger(SelectBaseSuitUseCase.name);

  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
  ) {}

  async execute(
    request: SelectBaseSuitRequest,
  ): Promise<SelectBaseSuitResponse> {
    try {
      const { roomId, actorId, suit } = request;
      const roomGameState = await this.roomService.getRoomGameState(roomId);
      const state = roomGameState.getState();
      if (state.gamePhase !== 'play' || state.gameOver) {
        return {
          success: false,
          error: 'Base suit can only be selected during play',
        };
      }

      if (
        !state.playState?.currentField ||
        state.playState.currentField.baseCard !== 'JOKER' ||
        state.playState.currentField.baseSuit
      ) {
        return { success: false, error: 'Cannot select base suit now' };
      }

      const player = resolvePlayerByActorId(roomGameState, actorId);
      if (!player) {
        return { success: false, error: 'Player not found in game state' };
      }

      if (!awaitsBaseSuitFrom(state.playState.currentField, player.seatId)) {
        return {
          success: false,
          error: "It's not your turn to select base suit",
        };
      }

      state.playState.currentField.baseSuit = suit;
      recordDecision(state, player, { kind: 'base-suit', baseSuit: suit });

      const events: GatewayEvent[] = [
        {
          scope: 'room',
          roomId,
          event: 'field-updated',
          payload: state.playState.currentField,
        },
      ];

      roomGameState.nextTurn();
      const nextPlayer = resolveCurrentPlayer(state);
      if (nextPlayer) {
        events.push({
          scope: 'room',
          roomId,
          event: 'update-turn',
          payload: nextPlayer.seatId,
        });
      }

      await roomGameState.saveState();

      return { success: true, events };
    } catch (error) {
      this.logger.error(
        'Unexpected error in SelectBaseSuitUseCase',
        error instanceof Error ? error.stack : String(error),
      );
      return { success: false, error: 'Internal server error' };
    }
  }
}
