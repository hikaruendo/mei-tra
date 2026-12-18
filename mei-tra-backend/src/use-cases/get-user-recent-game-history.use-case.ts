import { Inject, Injectable } from '@nestjs/common';
import { IRoomRepository } from '../repositories/interfaces/room.repository.interface';
import { IGameEventLogService } from '../services/interfaces/game-event-log.service.interface';
import {
  GAME_HISTORY_ACTION_TYPES,
  GameHistoryActionType,
  GameHistoryReplayActionType,
  RecentGameHistoryItem,
} from '../types/game-history.types';
import { IGetUserRecentGameHistoryUseCase } from './interfaces/get-user-recent-game-history.use-case.interface';

const DEFAULT_LIMIT = 10;

@Injectable()
export class GetUserRecentGameHistoryUseCase
  implements IGetUserRecentGameHistoryUseCase
{
  constructor(
    @Inject('IRoomRepository')
    private readonly roomRepository: IRoomRepository,
    @Inject('IGameEventLogService')
    private readonly gameEventLogService: IGameEventLogService,
  ) {}

  async execute(
    userId: string,
    limit: number = DEFAULT_LIMIT,
  ): Promise<RecentGameHistoryItem[]> {
    const matches =
      await this.roomRepository.findRecentCompletedMatchesByUserId(
        userId,
        Math.max(1, limit),
      );

    const items = await Promise.all(
      matches.map(async (match) => {
        const summary = await this.gameEventLogService.summarizeByRoomId(
          match.roomId,
          { matchId: match.matchId },
        );

        return {
          matchId: match.matchId,
          roomId: match.roomId,
          roomName: match.roomName,
          completedAt: match.completedAt,
          roundCount: summary.roundNumbers.length,
          totalEntries: summary.totalEntries,
          teamNames: match.teamNames,
          winningTeam: match.winningTeam ?? summary.winningTeam,
          lastActionType: this.toRecentActionType(summary.lastActionType),
        } satisfies RecentGameHistoryItem;
      }),
    );

    return items
      .filter((item) => item.totalEntries > 0)
      .sort(
        (left, right) =>
          right.completedAt.getTime() - left.completedAt.getTime(),
      );
  }

  private toRecentActionType(
    actionType: GameHistoryReplayActionType | null,
  ): GameHistoryActionType | null {
    return GAME_HISTORY_ACTION_TYPES.includes(
      actionType as GameHistoryActionType,
    )
      ? (actionType as GameHistoryActionType)
      : null;
  }
}
