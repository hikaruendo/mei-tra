import { Injectable, Logger, Inject } from '@nestjs/common';
import { IRoomService } from '../services/interfaces/room-service.interface';
import {
  CreateRoomRequest,
  CreateRoomResponse,
  ICreateRoomUseCase,
} from './interfaces/create-room.use-case.interface';
import { SessionUser } from '../types/session.types';
import { ActiveRoomMembershipConflictError } from '../types/room-membership.types';
import { isComPersonalityChoices, isPointsToWin } from '@contracts/room';
import { isComStrength, isGameMode } from '../types/room.types';

@Injectable()
export class CreateRoomUseCase implements ICreateRoomUseCase {
  private readonly logger = new Logger(CreateRoomUseCase.name);
  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
  ) {}

  async execute(request: CreateRoomRequest): Promise<CreateRoomResponse> {
    let createdRoomId: string | null = null;
    let creatingUserId: string | null = null;
    try {
      const {
        roomName,
        pointsToWin,
        gameMode,
        comStrength,
        comPersonalities,
        playerName,
        socketId,
        authenticatedUser,
      } = request;

      if (!isPointsToWin(pointsToWin)) {
        return { success: false, errorMessage: 'Invalid victory points' };
      }

      if (gameMode !== undefined && !isGameMode(gameMode)) {
        return { success: false, errorMessage: 'Invalid game mode' };
      }

      if (comStrength !== undefined && !isComStrength(comStrength)) {
        return { success: false, errorMessage: 'Invalid COM strength' };
      }

      if (
        comPersonalities !== undefined &&
        !isComPersonalityChoices(comPersonalities)
      ) {
        return { success: false, errorMessage: 'Invalid COM personality' };
      }

      if (!playerName) {
        this.logger.warn('Room creation attempted without player name');
        return {
          success: false,
          errorMessage: 'Name is required',
        };
      }

      const userId = authenticatedUser?.id;
      if (!userId) {
        this.logger.error('No authenticated user for room creation');
        return {
          success: false,
          errorMessage: 'Authentication required to create a room.',
        };
      }
      creatingUserId = userId;

      const hostUser: SessionUser = {
        socketId,
        name: playerName,
        userId: authenticatedUser.id,
        isAuthenticated: true,
      };

      const room = await this.roomService.createNewRoom(
        roomName,
        hostUser,
        pointsToWin,
        gameMode,
        comStrength,
        comPersonalities,
      );
      createdRoomId = room.id;

      const joined = await this.roomService.joinRoom(room.id, hostUser);
      if (!joined) {
        await this.cleanupFailedCreation(room.id, userId);
        return {
          success: false,
          errorMessage: 'Failed to join created room',
        };
      }

      await this.roomService.initCOMPlaceholders(room.id);
      const updatedRoom = await this.roomService.getRoom(room.id);
      if (!updatedRoom) {
        await this.cleanupFailedCreation(room.id, userId);
        return {
          success: false,
          errorMessage: 'Failed to load created room',
        };
      }

      const hostPlayer = updatedRoom.players.find(
        (player) => player.userId === authenticatedUser.id,
      );
      if (!hostPlayer) {
        await this.cleanupFailedCreation(room.id, userId);
        return {
          success: false,
          errorMessage: 'Host player not found in created room',
        };
      }

      // Table chat is committed by create_room_with_host_seat_atomic via its room trigger.

      const roomsList = await this.roomService.listRooms();

      return {
        success: true,
        data: {
          room: updatedRoom,
          roomsList,
          hostPlayer,
        },
      };
    } catch (error) {
      if (createdRoomId && creatingUserId) {
        await this.cleanupFailedCreation(createdRoomId, creatingUserId);
      } else if (creatingUserId) {
        await this.roomService.cancelRoomMembershipReservation(creatingUserId);
      }
      if (error instanceof ActiveRoomMembershipConflictError) {
        return {
          success: false,
          errorMessage: 'You are already active in another room.',
        };
      }
      this.logger.error(
        'Unexpected error while executing CreateRoomUseCase',
        error instanceof Error ? error.stack : String(error),
      );
      return {
        success: false,
        errorMessage: 'Failed to create room',
      };
    }
  }

  private async cleanupFailedCreation(
    roomId: string,
    userId: string,
  ): Promise<void> {
    try {
      await this.roomService.deleteRoom(roomId);
    } catch (error) {
      this.logger.error(
        `Failed to delete incomplete room ${roomId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
    try {
      await this.roomService.cancelRoomMembershipReservation(userId);
    } catch (error) {
      this.logger.error(
        `Failed to cancel incomplete room reservation for user ${userId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
