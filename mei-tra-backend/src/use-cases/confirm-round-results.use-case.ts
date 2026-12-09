import { allowsRoomAction } from '../domain/room-lifecycle';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { SeatId } from '../types/identity.types';
import { IRoomService } from '../services/interfaces/room-service.interface';
import { IGameEventLogService } from '../services/interfaces/game-event-log.service.interface';
import type { GatewayEvent } from './interfaces/gateway-event.interface';
import type { GameOverInstruction } from './interfaces/complete-field.use-case.interface';
import type { IScoreService } from '../services/interfaces/score-service.interface';
import { confirmRoundSettlement } from './helpers/round-completion.helper';

@Injectable()
export class ConfirmRoundResultsUseCase {
  private readonly logger = new Logger(ConfirmRoundResultsUseCase.name);
  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
    @Inject('IScoreService') private readonly scoreService: IScoreService,
    @Optional()
    @Inject('IGameEventLogService')
    private readonly gameEventLogService?: IGameEventLogService,
  ) {}

  async execute(
    roomId: string,
    actorSeatId: SeatId,
  ): Promise<{
    success: boolean;
    error?: string;
    events?: GatewayEvent[];
    gameOver?: GameOverInstruction;
  }> {
    const room = await this.roomService.getRoom(roomId);
    if (!room || !allowsRoomAction(room, 'run-game')) {
      return { success: false, error: 'Game is not active' };
    }
    if (room.hostSeatId !== actorSeatId) {
      return { success: false, error: 'Only the host can continue the game' };
    }

    const roomGameState = await this.roomService.getRoomGameState(roomId);
    const state = roomGameState.getState();
    if (state.gamePhase !== 'round-end' || state.gameOver) {
      return {
        success: false,
        error: 'Round results are not awaiting confirmation',
      };
    }

    const before = structuredClone(state);
    try {
      const completion = await confirmRoundSettlement({
        roomId,
        roomGameState,
        state,
        room,
        scoreService: this.scoreService,
        gameEventLogService: this.gameEventLogService,
      });
      return { success: true, ...completion };
    } catch (error) {
      // 保存の応答が失われた場合もDBの正本を読み、再確認による二重加点を防ぐ。
      try {
        await roomGameState.loadState(roomId);
      } catch (reloadError) {
        roomGameState.updateState(before);
        this.logger.error('確認失敗後の状態復元に失敗しました', reloadError);
      }
      this.logger.error('ラウンド確認に失敗しました', error);
      return { success: false, error: 'Failed to confirm round results' };
    }
  }
}
