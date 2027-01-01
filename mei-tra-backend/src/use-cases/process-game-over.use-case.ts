import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  IProcessGameOverUseCase,
  ProcessGameOverRequest,
} from './interfaces/process-game-over.use-case.interface';
import { IRoomService } from '../services/interfaces/room-service.interface';
import { IGameEventLogService } from '../services/interfaces/game-event-log.service.interface';
import { SessionUser } from '../types/session.types';
import type { SeatId } from '@contracts/ids';
import { PlayerTitlesService } from '../services/player-titles.service';

@Injectable()
export class ProcessGameOverUseCase implements IProcessGameOverUseCase {
  private readonly logger = new Logger(ProcessGameOverUseCase.name);

  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
    @Optional()
    @Inject('IGameEventLogService')
    private readonly gameEventLogService?: IGameEventLogService,
    @Optional() private readonly playerTitles?: PlayerTitlesService,
  ) {}

  async execute(request: ProcessGameOverRequest): Promise<void> {
    const { roomId, winningTeam, teamScores } = request;
    const room = await this.roomService.getRoom(roomId);
    if (!room) {
      return;
    }

    const roomGameState =
      typeof this.roomService.getRoomGameState === 'function'
        ? await this.roomService.getRoomGameState(roomId)
        : null;
    // Hold the completed snapshot across asynchronous stats writes. A rematch
    // must never receive the previous match's completion annotation.
    const completedState = roomGameState?.getState();

    const authenticatedPlayers = room.players
      .map((roomPlayer) => {
        const sessionUser =
          roomGameState &&
          typeof roomGameState.findSessionUserBySeatId === 'function'
            ? roomGameState.findSessionUserBySeatId(roomPlayer.seatId)
            : null;
        const userId = this.resolveAuthenticatedUserId(roomPlayer, sessionUser);

        if (!userId) {
          return null;
        }

        return {
          seatId: roomPlayer.seatId,
          team: roomPlayer.team,
          userId,
        };
      })
      .filter(
        (
          player,
        ): player is {
          seatId: SeatId;
          team: 0 | 1;
          userId: string;
        } => player !== null,
      );

    const updatePromises = authenticatedPlayers.map(async (player) => {
      const won = player.team === winningTeam;
      const playerScore = teamScores[player.team]?.total ?? 0;

      await this.roomService.updateUserGameStats(
        player.userId,
        won,
        playerScore,
      );

      return player;
    });

    const results = await Promise.allSettled(updatePromises);
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        this.logger.error(
          `Failed to update stats for user ${authenticatedPlayers[index].userId}:`,
          result.reason,
        );
      }
    });
    // Not awaited: the result screen must not wait for titles, and it judges
    // its own player's titles again when it loads them.
    void this.awardTitles(authenticatedPlayers.map(({ userId }) => userId));

    const updatedPlayers = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value.seatId] : [],
    );
    const failedUpdates = results.filter(
      (result) => result.status === 'rejected',
    ).length;

    await this.gameEventLogService?.log({
      roomId,
      actionType: 'player_stats_updated',
      actorSeatId: null,
      state: completedState,
      actionData: {
        winningTeam,
        updatedPlayers,
        updatedCount: updatedPlayers.length,
        skippedPlayers: room.players
          .filter(
            (roomPlayer) =>
              !authenticatedPlayers.some(
                (player) => player.seatId === roomPlayer.seatId,
              ),
          )
          .map((roomPlayer) => roomPlayer.seatId),
        failedCount: failedUpdates,
        finalScores: teamScores,
      },
    });

    await this.gameEventLogService?.pruneFinishedRoomHistory?.();
  }

  /** A title missed here is saved when the player next opens their titles. */
  private async awardTitles(userIds: string[]): Promise<void> {
    await Promise.all(
      userIds.map(async (userId) => {
        try {
          await this.playerTitles?.award(userId);
        } catch (error) {
          this.logger.error(`Failed to award titles to user ${userId}:`, error);
        }
      }),
    );
  }

  private resolveAuthenticatedUserId(
    roomPlayer: { userId?: string | null; isAuthenticated?: boolean },
    sessionUser: Pick<SessionUser, 'userId' | 'isAuthenticated'> | null,
  ): string | undefined {
    if (
      sessionUser?.isAuthenticated &&
      typeof sessionUser.userId === 'string' &&
      sessionUser.userId.length > 0
    ) {
      return sessionUser.userId;
    }

    if (typeof roomPlayer.userId === 'string' && roomPlayer.userId.length > 0) {
      return roomPlayer.userId;
    }

    return undefined;
  }
}
