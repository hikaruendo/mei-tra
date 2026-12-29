import { Inject, Injectable, Logger } from '@nestjs/common';
import type { GameStatePayload } from '@contracts/game';
import { IRoomService } from '../services/interfaces/room-service.interface';
import { toDomainPlayer } from '../adapters/player-adapters';
import { hideBrokenFlagsExceptSeat } from '../adapters/broken-flag-visibility';
import { Room } from '../types/room.types';
import {
  IWatchRoomUseCase,
  WatchRoomRequest,
  WatchRoomResponse,
} from './interfaces/watch-room.use-case.interface';
import { resolveTransportPlayers } from './helpers/player-resolution.helper';
import { asSeatId } from '../types/identity.types';
import { resolveCurrentSeatId } from '../domain/current-turn';
import { allowsRoomAction } from '../domain/room-lifecycle';
import { joinSeatOwnerIds } from '../domain/absent-owner';
import {
  toBlowStateContract,
  toCompletedFieldContract,
  toFieldContract,
} from '../adapters/game-contract-adapters';

@Injectable()
export class WatchRoomUseCase implements IWatchRoomUseCase {
  private readonly logger = new Logger(WatchRoomUseCase.name);

  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
  ) {}

  async execute(request: WatchRoomRequest): Promise<WatchRoomResponse> {
    try {
      const room = await this.roomService.getRoom(request.roomId);
      if (!room) {
        return { success: false, error: 'Room not found' };
      }

      if (!room.settings.allowSpectators) {
        return { success: false, error: 'Spectators are not allowed' };
      }

      const gameState = await this.buildSnapshotForRoom(room);
      if (!gameState) {
        return {
          success: false,
          error: 'Game is not active',
          returnToLobby: true,
        };
      }

      return {
        success: true,
        data: {
          room,
          gameState,
        },
      };
    } catch (error) {
      this.logger.error(
        'Unexpected error while executing WatchRoomUseCase',
        error instanceof Error ? error.stack : String(error),
      );
      return { success: false, error: 'Internal server error' };
    }
  }

  async buildSnapshot(roomId: string): Promise<GameStatePayload | null> {
    const room = await this.roomService.getRoom(roomId);
    return room ? this.buildSnapshotForRoom(room) : null;
  }

  private async buildSnapshotForRoom(
    room: Room,
  ): Promise<GameStatePayload | null> {
    const roomGameState = await this.roomService.getRoomGameState(room.id);
    const state = roomGameState.getState();
    if (!allowsRoomAction(room, 'watch')) {
      return null;
    }

    const statePlayers =
      state.players.length > 0
        ? state.players
        : room.players.map((player) => toDomainPlayer(player));
    const currentTurn = resolveCurrentSeatId(state);
    const spectatorPlayers = resolveTransportPlayers(
      roomGameState,
      statePlayers,
      {
        roomPlayers: room.players,
      },
    );

    return {
      matchId: state.matchId ?? undefined,
      players: hideBrokenFlagsExceptSeat(spectatorPlayers, null),
      gamePhase: state.gamePhase ?? 'waiting',
      currentField: state.playState?.currentField
        ? toFieldContract(state.playState.currentField)
        : null,
      currentTurnSeatId: currentTurn ? asSeatId(currentTurn) : null,
      blowState: toBlowStateContract(state.blowState),
      teamScores: state.teamScores,
      roundSettlement: state.roundSettlement ?? null,
      youSeatId: null,
      spectatorHands: Object.fromEntries(
        statePlayers.map((player) => [player.seatId, [...player.hand]]),
      ),
      isSpectator: true,
      joinSeatOwnerIds: allowsRoomAction(room, 'join')
        ? joinSeatOwnerIds(room.players, (seatId) =>
            roomGameState.getPlayerConnectionState(seatId),
          )
        : [],
      negriCard: state.playState?.negriCard ?? null,
      negriSeatId: state.playState?.negriSeatId
        ? asSeatId(state.playState.negriSeatId)
        : null,
      revealedHands: state.playState?.revealedHands ?? {},
      openDeclared: state.playState?.openDeclared ?? false,
      openResolved: state.playState?.openResolved ?? false,
      gameOver: state.gameOver
        ? {
            matchId: state.matchId ?? undefined,
            winner: state.gameOver.winner,
            winningTeam: state.gameOver.winningTeam,
            finalScores: state.gameOver.finalScores,
          }
        : null,
      fields: (state.playState?.fields ?? []).map(toCompletedFieldContract),
      roomId: room.id,
      hostSeatId: asSeatId(room.hostSeatId),
      pointsToWin: room.settings.pointsToWin,
      teamNames: room.settings.teamNames,
      gameMode: room.settings.gameMode ?? 'normal',
    };
  }
}
