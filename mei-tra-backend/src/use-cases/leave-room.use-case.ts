import { Injectable, Logger, Inject } from '@nestjs/common';
import { IRoomService } from '../services/interfaces/room-service.interface';
import {
  ILeaveRoomUseCase,
  LeaveRoomRequest,
  LeaveRoomResponse,
  LeaveRoomSuccessData,
} from './interfaces/leave-room.use-case.interface';
import { resolveRoomTransportPlayers } from './helpers/player-resolution.helper';
import { resolveRoomLifecycle } from '../domain/room-lifecycle';

@Injectable()
export class LeaveRoomUseCase implements ILeaveRoomUseCase {
  private readonly logger = new Logger(LeaveRoomUseCase.name);

  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
  ) {}

  async execute(request: LeaveRoomRequest): Promise<LeaveRoomResponse> {
    try {
      const { seatId, roomId } = request;

      const room = await this.roomService.getRoom(roomId);
      if (!room) {
        return {
          success: false,
          errorMessage: 'Room not found',
        };
      }

      const player = room.players.find((p) => p.seatId === seatId);
      if (!player) {
        return {
          success: false,
          errorMessage: 'Player not found in room',
        };
      }

      const success = await this.roomService.leaveRoom(roomId, seatId);
      if (!success) {
        return {
          success: false,
          errorMessage: 'Failed to leave room',
        };
      }

      const roomsList = await this.roomService.listRooms();
      const roomExists = await this.roomService.getRoom(roomId);

      const baseResponse: LeaveRoomSuccessData = {
        seatId: player.seatId,
        roomDeleted: !roomExists,
        roomsList,
      };

      if (!roomExists) {
        return {
          success: true,
          data: baseResponse,
        };
      }

      if (
        resolveRoomLifecycle(roomExists) === 'finished' &&
        roomExists.players.every((seat) => seat.isCOM)
      ) {
        return {
          success: true,
          data: { ...baseResponse, spectatorsBackToLobby: true },
        };
      }

      const roomGameState = await this.roomService.getRoomGameState(roomId);
      const state = roomGameState.getState();

      const updatedPlayers = resolveRoomTransportPlayers(
        roomGameState,
        roomExists,
        { statePlayers: state.players },
      );

      return {
        success: true,
        data: {
          ...baseResponse,
          room: roomExists,
          statePlayers: state.players,
          updatedPlayers,
          blowState: state.blowState,
          // COMが空席を引き継ぐためゲームは継続 (gamePausedMessage は送らない)
        },
      };
    } catch (error) {
      this.logger.error(
        'Unexpected error while executing LeaveRoomUseCase',
        error instanceof Error ? error.stack : String(error),
      );
      return {
        success: false,
        errorMessage: 'Internal server error',
      };
    }
  }
}
