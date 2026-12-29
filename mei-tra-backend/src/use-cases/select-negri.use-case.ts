import { recordDecision } from '../domain/game-decision';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  SelectNegriRequest,
  SelectNegriResponse,
  ISelectNegriUseCase,
} from './interfaces/select-negri.use-case.interface';
import { IRoomService } from '../services/interfaces/room-service.interface';
import { IBlowService } from '../services/interfaces/blow-service.interface';
import { GatewayEvent } from './interfaces/gateway-event.interface';
import {
  buildPlayerSyncEvents,
  resolvePlayerByActorId,
  resolveTransportPlayers,
} from './helpers/player-resolution.helper';
import { HIDDEN_NEGRI_CARD } from '../adapters/negri-visibility';
import type { PlaySetupCompletePayload } from '@contracts/game';
import {
  canRevealFourJacksAfterAgari,
  getBrokenHandRevealPendingError,
  REQUIRED_BROKEN_HAND_REVEAL_ERROR,
} from './helpers/broken-hand.helper';
import { asSeatId } from '../types/identity.types';
import { setCurrentSeat } from '../domain/current-turn';
import { appendChomboCandidate } from '../domain/chombo-candidates';
import { IChomboService } from '../services/interfaces/chombo-service.interface';

@Injectable()
export class SelectNegriUseCase implements ISelectNegriUseCase {
  private readonly logger = new Logger(SelectNegriUseCase.name);

  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
    @Inject('IBlowService') private readonly blowService: IBlowService,
    @Optional()
    @Inject('IChomboService')
    private readonly chomboService?: IChomboService,
  ) {}

  async execute(request: SelectNegriRequest): Promise<SelectNegriResponse> {
    try {
      const { roomId, actorId, card } = request;
      const roomGameState = await this.roomService.getRoomGameState(roomId);
      const state = roomGameState.getState();
      const room = await this.roomService.getRoom(roomId);
      const isProMode = room?.settings.gameMode === 'pro';
      const player = resolvePlayerByActorId(roomGameState, actorId);

      if (!player) {
        return { success: false, error: 'Player not found in game state' };
      }

      if (state.gamePhase !== 'play') {
        return { success: false, error: 'Cannot select Negri card now' };
      }
      if (!state.playState) {
        return { success: false, error: 'Play state is unavailable' };
      }

      const pendingError = getBrokenHandRevealPendingError(state);
      if (pendingError) {
        return { success: false, error: pendingError };
      }
      if (!isProMode && canRevealFourJacksAfterAgari(state, player)) {
        return { success: false, error: REQUIRED_BROKEN_HAND_REVEAL_ERROR };
      }

      if (!isProMode && !roomGameState.isPlayerTurn(player.seatId)) {
        return { success: false, error: "It's not your turn to select Negri" };
      }

      const winner = this.blowService.findHighestDeclaration(
        state.blowState.declarations,
      );
      if (!winner) {
        return {
          success: false,
          error: 'Failed to determine declaration winner',
        };
      }
      if (winner.seatId !== player.seatId) {
        return {
          success: false,
          error: 'Only the declaration winner may select Negri',
        };
      }
      if (isProMode && (state.playState?.fields.length ?? 0) >= 10) {
        return { success: false, error: 'Negri selection window has ended' };
      }
      if (!player.hand.includes(card)) {
        return { success: false, error: 'Selected card is not in hand' };
      }

      const currentField = state.playState.currentField;
      const playHasStarted = Boolean(
        currentField?.cards.length || state.playState.fields.length,
      );

      if (!state.playState.currentField) {
        state.playState.currentField = {
          cards: [],
          playedBySeatIds: [],
          baseCard: '',
          dealerSeatId: asSeatId(player.seatId),
          isComplete: false,
        };
      }
      if (isProMode) {
        state.playState.chomboRoundNumber ??= state.roundNumber;
      }
      state.playState.negriCard = card;
      recordDecision(
        state,
        player,
        { kind: 'negri', card },
        request.comDecisionSource,
      );
      state.playState.negriSeatId = asSeatId(player.seatId);
      state.playState.chomboViolations = (
        state.playState.chomboViolations ?? []
      ).filter(
        (violation) =>
          !(
            violation.violatorSeatId === player.seatId &&
            violation.type === 'negri-forget' &&
            !violation.reportedBySeatId
          ),
      );

      // Setting a jack aside would hide that the hand held all four.
      if (isProMode && !player.isCOM) {
        state.playState.chomboViolations = appendChomboCandidate(
          state.playState.chomboViolations,
          this.chomboService?.checkViolations(
            asSeatId(player.seatId),
            'check-four-jack',
            { player, hasBroken: player.hasBroken },
          ),
        );
      }

      player.hand = player.hand.filter((c) => c !== card);
      // Setting the other card aside can leave only the Joker, which misses the
      // tanzen just as playing that card would.
      if (isProMode && !player.isCOM) {
        state.playState.chomboViolations = appendChomboCandidate(
          state.playState.chomboViolations ?? [],
          this.chomboService?.checkViolations(
            asSeatId(player.seatId),
            'check-last-card',
            { player },
          ),
        );
      }

      const winnerIndex = state.players.findIndex(
        (p) => p.seatId === winner.seatId,
      );
      if (winnerIndex === -1) {
        return {
          success: false,
          error: 'Declaration winner not found among players',
        };
      }

      // A pro-mode Negri can be placed outside the owner's turn. Preserve the
      // active player in that case; only initial Negri selection starts play
      // at the declaration winner as in normal mode.
      if (!isProMode || !playHasStarted) {
        setCurrentSeat(state, winner.seatId);
      }
      const startingSeatId = state.currentSeatId ?? winner.seatId;
      const setup: PlaySetupCompletePayload = {
        negriCard: card,
        negriSeatId: asSeatId(player.seatId),
        startingSeatId: asSeatId(startingSeatId),
      };
      const [owner] = resolveTransportPlayers(roomGameState, [player], {
        roomPlayers: room?.players,
      });
      const events: GatewayEvent[] = [
        ...buildPlayerSyncEvents(roomGameState, roomId, state.players, {
          room,
        }),
        {
          scope: 'room',
          roomId,
          event: 'play-setup-complete',
          payload: { ...setup, negriCard: HIDDEN_NEGRI_CARD },
          ...(owner?.userId && !owner.isCOM
            ? { ownCopy: { userId: owner.userId, payload: setup } }
            : {}),
        },
        {
          scope: 'room',
          roomId,
          event: 'update-turn',
          payload: startingSeatId,
        },
      ];

      await roomGameState.saveState();

      return { success: true, events };
    } catch (error) {
      this.logger.error(
        'Unexpected error in SelectNegriUseCase',
        error instanceof Error ? error.stack : String(error),
      );
      return { success: false, error: 'Internal server error' };
    }
  }
}
