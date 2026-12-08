import { Injectable, Logger, Inject } from '@nestjs/common';
import { ITogglePlayerReadyUseCase } from './interfaces/toggle-player-ready.use-case.interface';
import { IRoomService } from '../services/interfaces/room-service.interface';
import {
  TogglePlayerReadyRequest,
  TogglePlayerReadyResponse,
} from './interfaces/toggle-player-ready.use-case.interface';
import { allowsRoomAction } from '../domain/room-lifecycle';
import { resolveRoomTransportPlayers } from './helpers/player-resolution.helper';

@Injectable()
export class TogglePlayerReadyUseCase implements ITogglePlayerReadyUseCase {
  private readonly logger = new Logger(TogglePlayerReadyUseCase.name);

  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
  ) {}

  async execute(
    request: TogglePlayerReadyRequest,
  ): Promise<TogglePlayerReadyResponse> {
    try {
      const { roomId, actorSeatId } = request;
      const room = await this.roomService.getRoom(roomId);
      if (!room) {
        return { success: false, error: 'Room not found' };
      }

      if (!allowsRoomAction(room, 'lobby')) {
        return { success: false, error: 'Room is not waiting for players' };
      }

      const player = room.players.find((p) => p.seatId === actorSeatId);
      if (!player) {
        return { success: false, error: 'Player not found in room' };
      }

      const newReadyState = !player.isReady;
      const updateSuccess = await this.roomService.updatePlayerInRoom(
        roomId,
        actorSeatId,
        { isReady: newReadyState },
      );

      if (!updateSuccess) {
        return {
          success: false,
          error: 'Failed to update player ready state',
        };
      }

      const updatedRoom = await this.roomService.getRoom(roomId);
      const nextRoom = updatedRoom ?? room;
      const roomGameState = await this.roomService.getRoomGameState(roomId);
      return {
        success: true,
        updatedRoom: nextRoom,
        updatedPlayers: resolveRoomTransportPlayers(roomGameState, nextRoom),
      };
    } catch (error) {
      this.logger.error(
        'Unexpected error in TogglePlayerReadyUseCase',
        error instanceof Error ? error.stack : String(error),
      );
      return { success: false, error: 'Internal server error' };
    }
  }
}
