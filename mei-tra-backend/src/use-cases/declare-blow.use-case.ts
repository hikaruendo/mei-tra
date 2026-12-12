import { recordDecision } from '../domain/game-decision';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  IDeclareBlowUseCase,
  DeclareBlowRequest,
  DeclareBlowResponse,
} from './interfaces/declare-blow.use-case.interface';
import { IRoomService } from '../services/interfaces/room-service.interface';
import { IBlowService } from '../services/interfaces/blow-service.interface';
import { ICardService } from '../services/interfaces/card-service.interface';
import { GatewayEvent } from './interfaces/gateway-event.interface';
import {
  buildPlayerSyncEvents,
  resolvePlayerByActorId,
} from './helpers/player-resolution.helper';
import { IGameEventLogService } from '../services/interfaces/game-event-log.service.interface';
import {
  transitionToPlayPhase,
  TransitionResult,
} from './blow-phase-transition.helper';
import {
  getBrokenHandRevealPendingError,
  getRequiredBrokenHandRevealError,
} from './helpers/broken-hand.helper';
import {
  countPlayersActedInBlow,
  hasPlayerDeclaredInBlow,
  hasPlayerPassedInBlow,
} from './helpers/blow-action.helper';
import { asSeatId } from '../types/identity.types';
import { toBlowUpdatedPayload } from '../adapters/game-contract-adapters';
import { resolveCurrentPlayer } from '../domain/current-turn';

@Injectable()
export class DeclareBlowUseCase implements IDeclareBlowUseCase {
  private readonly logger = new Logger(DeclareBlowUseCase.name);

  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
    @Inject('IBlowService') private readonly blowService: IBlowService,
    @Inject('ICardService') private readonly cardService: ICardService,
    @Optional()
    @Inject('IGameEventLogService')
    private readonly gameEventLogService?: IGameEventLogService,
  ) {}

  async execute(request: DeclareBlowRequest): Promise<DeclareBlowResponse> {
    try {
      const { roomId, actorId, declaration } = request;
      const roomGameState = await this.roomService.getRoomGameState(roomId);
      const state = roomGameState.getState();
      const player = resolvePlayerByActorId(roomGameState, actorId);

      if (!player) {
        return { success: false, error: 'Player not found in game state' };
      }

      if (state.gamePhase !== 'blow') {
        return { success: false, error: 'Cannot declare now' };
      }

      const pendingError = await getBrokenHandRevealPendingError(roomGameState);
      if (pendingError) {
        return { success: false, error: pendingError };
      }

      if (!roomGameState.isPlayerTurn(player.seatId)) {
        return { success: false, error: "It's not your turn to declare" };
      }

      const room = await this.roomService.getRoom(roomId);
      const requiredBrokenError = getRequiredBrokenHandRevealError(
        player,
        room?.settings.gameMode,
      );
      if (requiredBrokenError) {
        return { success: false, error: requiredBrokenError };
      }

      // Check if player has already declared in this blow phase
      if (hasPlayerDeclaredInBlow(state.blowState, player.seatId)) {
        return {
          success: false,
          error: 'You have already declared in this blow phase',
        };
      }

      // Check if player has already passed in this blow phase
      if (hasPlayerPassedInBlow(state.blowState, player)) {
        return {
          success: false,
          error: 'You have already passed in this blow phase',
        };
      }

      if (
        !this.blowService.isValidDeclaration(
          declaration,
          state.blowState.currentHighestDeclaration,
        )
      ) {
        return { success: false, error: 'Invalid declaration' };
      }

      const newDeclaration = this.blowService.createDeclaration(
        player.seatId,
        player.team,
        declaration.trumpType,
        declaration.numberOfPairs,
      );

      state.blowState.actionHistory ??= [];
      state.blowState.declarations.push(newDeclaration);
      state.blowState.actionHistory.push({
        type: 'declare',
        seatId: asSeatId(player.seatId),
        trumpType: declaration.trumpType,
        numberOfPairs: declaration.numberOfPairs,
        timestamp: newDeclaration.timestamp,
      });
      state.blowState.currentHighestDeclaration = newDeclaration;
      recordDecision(
        state,
        player,
        {
          kind: 'blow-declare',
          declaration: {
            trumpType: declaration.trumpType,
            numberOfPairs: declaration.numberOfPairs,
          },
        },
        request.comDecisionSource,
      );

      await this.gameEventLogService?.log({
        roomId,
        actionType: 'blow_declared',
        actorSeatId: asSeatId(player.seatId),
        state,
        actionData: {
          declaration: {
            trumpType: declaration.trumpType,
            numberOfPairs: declaration.numberOfPairs,
          },
          currentHighestDeclaration: state.blowState.currentHighestDeclaration,
          declarationsCount: state.blowState.declarations.length,
        },
      });

      const events: GatewayEvent[] = [
        {
          scope: 'room',
          roomId,
          event: 'blow-updated',
          payload: toBlowUpdatedPayload(state.blowState),
        },
      ];
      events.push(
        ...buildPlayerSyncEvents(roomGameState, roomId, state.players, {
          room,
        }),
      );

      // Calculate how many players have acted (declared or passed)
      const actedCount = countPlayersActedInBlow(
        state.players,
        state.blowState,
      );

      // If all players have acted, transition to play phase
      if (actedCount === state.players.length) {
        const transition: TransitionResult = await transitionToPlayPhase({
          roomId,
          roomGameState,
          room,
          state,
          blowService: this.blowService,
          cardService: this.cardService,
          gameEventLogService: this.gameEventLogService,
        });

        return {
          success: true,
          events: [...events, ...transition.events],
          delayedEvents: transition.delayedEvents,
        };
      }

      // Not all players have acted yet - continue to next player
      roomGameState.nextTurn();

      // Skip players who have already acted (passed or declared)
      let attempts = 0;
      const maxAttempts = state.players.length;
      while (attempts < maxAttempts) {
        const currentPlayer = resolveCurrentPlayer(state);
        if (!currentPlayer) {
          break;
        }
        const hasActed =
          hasPlayerDeclaredInBlow(state.blowState, currentPlayer.seatId) ||
          hasPlayerPassedInBlow(state.blowState, currentPlayer);

        if (!hasActed) {
          break; // Found a player who hasn't acted yet
        }

        roomGameState.nextTurn();
        attempts++;
      }

      // Save the final turn state after skipping
      await roomGameState.saveState();

      const nextPlayer = resolveCurrentPlayer(state);
      if (nextPlayer) {
        events.push({
          scope: 'room',
          roomId,
          event: 'update-turn',
          payload: nextPlayer.seatId,
        });
      }

      return { success: true, events };
    } catch (error) {
      this.logger.error(
        'Unexpected error in DeclareBlowUseCase',
        error instanceof Error ? error.stack : String(error),
      );
      return { success: false, error: 'Internal server error' };
    }
  }
}
