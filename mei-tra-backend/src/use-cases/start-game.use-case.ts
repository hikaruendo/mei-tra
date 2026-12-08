import { Injectable, Logger, Inject, Optional } from '@nestjs/common';
import { IRoomService } from '../services/interfaces/room-service.interface';
import {
  IStartGameUseCase,
  StartGameRequest,
  StartGameResponse,
} from './interfaces/start-game.use-case.interface';
import { Room } from '../types/room.types';
import { IGameEventLogService } from '../services/interfaces/game-event-log.service.interface';
import { IUserProfileRepository } from '../repositories/interfaces/user-profile.repository.interface';
import { toDomainPlayer } from '../adapters/player-adapters';
import { GameStateService } from '../services/game-state.service';
import { GameState } from '../types/game.types';
import { asSeatId } from '../types/identity.types';
import { resolveRoomLifecycle } from '../domain/room-lifecycle';
import {
  resolveCurrentPlayer,
  resolveCurrentPlayerIndex,
} from '../domain/current-turn';

@Injectable()
export class StartGameUseCase implements IStartGameUseCase {
  private readonly logger = new Logger(StartGameUseCase.name);

  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
    @Optional()
    @Inject('IGameEventLogService')
    private readonly gameEventLogService?: IGameEventLogService,
    @Optional()
    @Inject('IUserProfileRepository')
    private readonly userProfileRepository?: IUserProfileRepository,
  ) {}

  async execute(request: StartGameRequest): Promise<StartGameResponse> {
    let roomGameState: GameStateService | undefined;
    try {
      const { roomId, actorSeatId } = request;

      const room = await this.roomService.getRoom(roomId);
      if (!room) {
        return {
          success: false,
          errorMessage: 'Room not found',
        };
      }

      roomGameState = await this.roomService.getRoomGameState(roomId);
      const player = room.players.find((p) => p.seatId === actorSeatId);
      if (!player) {
        this.logger.error('Player not found in game state for game start', {
          actorSeatId,
          roomId,
        });
        return {
          success: false,
          errorMessage:
            'Player not found in game state. Please rejoin the room.',
        };
      }

      // Authorization check: verify the requesting player is the host
      if (room.hostSeatId !== actorSeatId) {
        return {
          success: false,
          errorMessage: 'Only the host can start the game',
        };
      }

      const lifecycle = resolveRoomLifecycle(room, roomGameState.getState());
      if (lifecycle !== 'waiting' && lifecycle !== 'finished') {
        return { success: false, errorMessage: 'Game is already in progress' };
      }

      if (
        lifecycle === 'finished' &&
        process.env.ROOM_REMATCH_ENABLED === 'false'
      ) {
        return { success: false, errorMessage: 'Rematches are disabled' };
      }

      const { canStart, reason } = await this.roomService.canStartGame(roomId);
      if (!canStart) {
        return {
          success: false,
          errorMessage: reason || 'Cannot start game',
        };
      }

      // 空席をCOMで埋めてからゲーム開始
      await this.roomService.fillVacantSeatsWithCOM(roomId);
      const roomWithFilledSeats = await this.roomService.getRoom(roomId);
      if (!roomWithFilledSeats) {
        return {
          success: false,
          errorMessage: 'Room not found after filling vacant seats',
        };
      }

      const teamValidationError =
        this.validateFullRoomTeamBalance(roomWithFilledSeats);
      if (teamValidationError) {
        return {
          success: false,
          errorMessage: teamValidationError,
        };
      }

      roomWithFilledSeats.players = this.arrangeRoomPlayersForSeatOrder(
        roomWithFilledSeats.players,
      );
      this.syncStatePlayersFromRoom(roomGameState, roomWithFilledSeats);
      await roomGameState.persistRoster(
        roomWithFilledSeats.players,
        roomWithFilledSeats.hostSeatId,
      );

      // The match and room become playing together when the new state is saved.
      roomGameState.startGame();

      let updatedState = roomGameState.getState();
      const currentPlayerIndex = resolveCurrentPlayerIndex(updatedState);
      if (currentPlayerIndex === -1) {
        return {
          success: false,
          errorMessage: 'Current turn seat was not initialized',
        };
      }
      if (updatedState.blowState.currentBlowIndex !== currentPlayerIndex) {
        const currentPlayer = resolveCurrentPlayer(updatedState);
        roomGameState.updateState({
          currentSeatId: currentPlayer ? asSeatId(currentPlayer.seatId) : null,
          blowState: {
            ...updatedState.blowState,
            currentBlowIndex: currentPlayerIndex,
          },
        });
        updatedState = roomGameState.getState();
      }
      updatedState.pointsToWin = room.settings.pointsToWin;

      // Reset all players' isPasser flag at blow phase start
      updatedState.players.forEach((p) => {
        p.isPasser = false;
      });

      const currentTurnPlayer = resolveCurrentPlayer(updatedState);
      if (!currentTurnPlayer) {
        return {
          success: false,
          errorMessage: 'Current turn seat was not initialized',
        };
      }
      const firstTurnRevealEnabled =
        await this.resolveFirstTurnRevealEnabled(roomWithFilledSeats);
      const firstBlowPlayer =
        updatedState.players[updatedState.blowState.currentBlowIndex];

      await roomGameState.saveState();

      await this.gameEventLogService?.log({
        roomId,
        actionType: 'game_started',
        actorSeatId,
        state: updatedState,
        actionData: {
          startedBySeatId: actorSeatId,
          firstBlowSeatId: firstBlowPlayer?.seatId ?? null,
          pointsToWin: updatedState.pointsToWin,
          playerCount: updatedState.players.length,
          startingHandsBySeatId: Object.fromEntries(
            updatedState.players.map((player) => [
              player.seatId,
              [...player.hand],
            ]),
          ),
        },
      });

      return {
        success: true,
        data: {
          players: updatedState.players,
          pointsToWin: updatedState.pointsToWin,
          updatePhase: {
            phase: updatedState.gamePhase,
            scores: updatedState.teamScores,
            winner: null,
          },
          currentTurnSeatId: asSeatId(currentTurnPlayer.seatId),
          firstTurnRevealEnabled,
        },
      };
    } catch (error) {
      if (roomGameState) {
        try {
          await roomGameState.loadState(request.roomId);
        } catch (reloadError) {
          this.logger.error(
            'Failed to reload state after start failure',
            reloadError,
          );
        }
      }
      this.logger.error(
        'Unexpected error while executing StartGameUseCase',
        error instanceof Error ? error.stack : String(error),
      );
      return {
        success: false,
        errorMessage: 'Failed to start game',
      };
    }
  }

  /**
   * The reveal reserves ~6s of animation time; skip it when every seated
   * human has it turned off so an all-COM table starts immediately. Missing
   * repository, missing profiles, guests, and lookup failures all count as
   * "wants the animation" — the delay is the safe default.
   */
  private async resolveFirstTurnRevealEnabled(room: Room): Promise<boolean> {
    if (!this.userProfileRepository) {
      return true;
    }

    const humanUserIds = room.players
      .filter((player) => !player.isCOM && player.userId)
      .map((player) => player.userId as string);
    if (humanUserIds.length === 0) {
      return true;
    }

    try {
      const profiles = await Promise.all(
        humanUserIds.map((userId) =>
          this.userProfileRepository!.findById(userId),
        ),
      );
      return profiles.some(
        (profile) => profile?.preferences?.startPlayerAnimation !== false,
      );
    } catch (error) {
      this.logger.warn(
        `Failed to resolve start reveal preferences; keeping the reveal delay`,
        error instanceof Error ? error.message : String(error),
      );
      return true;
    }
  }

  private syncStatePlayersFromRoom(
    roomGameState: GameStateService,
    room: Room,
  ): GameState {
    const state = roomGameState.getState();

    // Waiting-room seat order is driven by room.players, so rebuild the in-memory
    // players array from that source before starting. This keeps the play order
    // aligned with the shuffled seat arrangement instead of any stale game-state order.
    const existingPlayers = new Map(
      state.players.map((statePlayer) => [statePlayer.seatId, statePlayer]),
    );
    state.players = room.players.map((roomPlayer) => {
      const existingPlayer = existingPlayers.get(roomPlayer.seatId);

      if (!existingPlayer) {
        if (typeof roomGameState.registerSeatToken === 'function') {
          roomGameState.registerSeatToken(roomPlayer.seatId, roomPlayer.seatId);
        }
        return {
          ...toDomainPlayer(roomPlayer),
        };
      }

      return {
        ...toDomainPlayer(existingPlayer),
        ...toDomainPlayer(roomPlayer),
        hand: [...existingPlayer.hand],
        isPasser: existingPlayer.isPasser,
        hasBroken: existingPlayer.hasBroken,
        hasRequiredBroken: existingPlayer.hasRequiredBroken,
      };
    });

    return state;
  }

  private arrangeRoomPlayersForSeatOrder(
    players: Room['players'],
  ): Room['players'] {
    const team0Players = players.filter((player) => player.team === 0);
    const team1Players = players.filter((player) => player.team === 1);

    if (team0Players.length === 0 || team1Players.length === 0) {
      return players.map((player, seatIndex) => ({ ...player, seatIndex }));
    }

    const orderedPlayers: Room['players'] = [];
    const maxTeamSize = Math.max(team0Players.length, team1Players.length);

    for (let teamIndex = 0; teamIndex < maxTeamSize; teamIndex += 1) {
      const team0Player = team0Players[teamIndex];
      const team1Player = team1Players[teamIndex];
      if (team0Player) {
        orderedPlayers.push(team0Player);
      }
      if (team1Player) {
        orderedPlayers.push(team1Player);
      }
    }

    if (orderedPlayers.length !== players.length) {
      throw new Error('Failed to arrange the complete room roster');
    }

    return orderedPlayers.map((player, seatIndex) => ({
      ...player,
      seatIndex,
    }));
  }

  private validateFullRoomTeamBalance(room: Room): string | null {
    const maxPlayers = room.settings.maxPlayers;
    if (room.players.length !== maxPlayers) {
      return null;
    }

    const team0Count = room.players.filter(
      (player) => player.team === 0,
    ).length;
    const team1Count = room.players.filter(
      (player) => player.team === 1,
    ).length;
    const expectedTeamSize = maxPlayers / 2;

    if (team0Count !== expectedTeamSize || team1Count !== expectedTeamSize) {
      return 'Teams must be balanced before starting the game';
    }

    return null;
  }
}
