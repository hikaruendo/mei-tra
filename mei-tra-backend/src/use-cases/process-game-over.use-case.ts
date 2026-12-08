import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  IProcessGameOverUseCase,
  ProcessGameOverRequest,
} from './interfaces/process-game-over.use-case.interface';
import { IRoomService } from '../services/interfaces/room-service.interface';
import { IGameEventLogService } from '../services/interfaces/game-event-log.service.interface';
import { SessionUser } from '../types/session.types';
import type { SeatId } from '@contracts/ids';

@Injectable()
export class ProcessGameOverUseCase implements IProcessGameOverUseCase {
  private readonly logger = new Logger(ProcessGameOverUseCase.name);

  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
    @Optional()
    @Inject('IGameEventLogService')
    private readonly gameEventLogService?: IGameEventLogService,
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
