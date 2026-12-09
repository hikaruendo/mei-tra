import { allowsRoomAction } from '../domain/room-lifecycle';
import { GameStateVersionConflictError } from '../domain/game-state-version-conflict';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { SeatId } from '../types/identity.types';
import { IRoomService } from '../services/interfaces/room-service.interface';
import { IGameEventLogService } from '../services/interfaces/game-event-log.service.interface';
import type { GatewayEvent } from './interfaces/gateway-event.interface';
import type { GameOverInstruction } from './interfaces/complete-field.use-case.interface';
import type { IScoreService } from '../services/interfaces/score-service.interface';
import {
  buildNextRoundEvents,
  buildRoundCompletion,
  buildRoundEndLogEntries,
  buildRoundResetLogEntry,
  completeRoundAfterChombo,
  startNextRound,
  type RoundCompletion,
} from './helpers/round-completion.helper';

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
    let completion: RoundCompletion = { events: [] };
    let roundLogged = !before.roundSettlement?.scorePending;
    // 保存済みと確認できた場合だけ、一度の再開で後続処理を完了する。
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const current = roomGameState.getState();
        const settlement = current.roundSettlement;
        if (settlement?.scorePending) {
          const confirmed = { ...settlement, scorePending: false };
          current.roundSettlement = confirmed;
          this.scoreService.addPoints(
            confirmed.awardedTeam,
            confirmed.pointsAwarded,
            current.teamScores,
            current.teamScoreRecords,
            'Chombo points',
          );
          completion = await completeRoundAfterChombo(
            {
              roomId,
              roomGameState,
              state: current,
              room,
              gameEventLogService: this.gameEventLogService,
            },
            confirmed,
          );
          roundLogged = true;
          if (completion.gameOver) return { success: true, ...completion };
        }
        const events = await startNextRound(
          roomId,
          roomGameState,
          current,
          room,
          this.gameEventLogService,
        );
        return { success: true, events: [...completion.events, ...events] };
      } catch (error) {
        const failedVersion = roomGameState.getState().version;
        this.logger.error('ラウンド確認に失敗しました', error);
        try {
          await roomGameState.loadState(roomId);
        } catch (reloadError) {
          roomGameState.updateState(before);
          this.logger.error('確認失敗後の状態復元に失敗しました', reloadError);
          break;
        }
        const restored = roomGameState.getState();
        // 競合で拒否された更新は、他の確認が担う終了処理を再実行しない。
        if (error instanceof GameStateVersionConflictError) break;
        if (restored.matchId !== before.matchId) break;
        const pending = before.roundSettlement;
        const saved = restored.roundSettlement;
        const confirmed =
          pending?.scorePending &&
          saved?.scorePending === false &&
          restored.roundNumber === before.roundNumber &&
          saved.roundNumber === pending.roundNumber &&
          saved.kind === pending.kind &&
          saved.awardedTeam === pending.awardedTeam &&
          saved.pointsAwarded === pending.pointsAwarded;
        if (confirmed && restored.gamePhase === 'round-end') {
          completion = buildRoundCompletion(roomId, restored);
          if (!roundLogged) {
            for (const entry of buildRoundEndLogEntries(
              roomId,
              restored,
              before.version,
            )) {
              await this.gameEventLogService?.log(entry);
            }
            roundLogged = true;
          }
          if (completion.gameOver) return { success: true, ...completion };
          continue;
        }
        if (
          restored.roundNumber === before.roundNumber + 1 &&
          restored.gamePhase === 'blow' &&
          !restored.gameOver
        ) {
          await this.gameEventLogService?.log(
            buildRoundResetLogEntry(roomId, restored, failedVersion),
          );
          return {
            success: true,
            events: [
              ...completion.events,
              ...buildNextRoundEvents(roomId, roomGameState, restored, room),
            ],
          };
        }
        break;
      }
    }
    return { success: false, error: 'Failed to confirm round results' };
  }
}
