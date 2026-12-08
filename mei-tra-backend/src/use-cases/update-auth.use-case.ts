import { randomUUID } from 'crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  IUpdateAuthUseCase,
  UpdateAuthRequest,
  UpdateAuthResponse,
} from './interfaces/update-auth.use-case.interface';
import { AuthService } from '../auth/auth.service';
import { IGameStateService } from '../services/interfaces/game-state-service.interface';
import { IRoomService } from '../services/interfaces/room-service.interface';
import { GatewayEvent } from './interfaces/gateway-event.interface';
import { AuthenticatedUser } from '../types/user.types';
import type { SeatId } from '../types/identity.types';
import {
  buildPlayerSyncEvents,
  resolvePlayerByActorId,
  resolvePlayerBySocketId,
} from './helpers/player-resolution.helper';

@Injectable()
export class UpdateAuthUseCase implements IUpdateAuthUseCase {
  private readonly logger = new Logger(UpdateAuthUseCase.name);

  constructor(
    private readonly authService: AuthService,
    @Inject('IGameStateService') private readonly gameState: IGameStateService,
    @Inject('IRoomService') private readonly roomService: IRoomService,
  ) {}

  async execute(request: UpdateAuthRequest): Promise<UpdateAuthResponse> {
    try {
      if (!request.token) {
        return { success: false, error: 'No token provided' };
      }

      const authenticatedUser = await this.authService.getUserFromSocketToken(
        request.token,
        { bypassCache: true },
      );

      if (!authenticatedUser) {
        return { success: false, error: 'Token validation failed' };
      }

      const roomSync = await this.syncRoomPlayer(
        request.currentRoomId,
        request.socketId,
        authenticatedUser,
      );

      const broadcastEvents = this.ensureUserRegistered(
        request.socketId,
        authenticatedUser,
        request.handshakeName,
        roomSync?.seatId,
      );

      return {
        success: true,
        authenticatedUser,
        broadcastEvents,
        roomEvents: roomSync?.events,
      };
    } catch (error) {
      this.logger.error('Unexpected error in UpdateAuthUseCase', error);
      return { success: false, error: 'Internal server error' };
    }
  }

  private ensureUserRegistered(
    socketId: string,
    authenticatedUser: AuthenticatedUser,
    handshakeName?: string,
    seatId?: SeatId,
  ): GatewayEvent[] {
    const displayName =
      authenticatedUser.profile?.displayName ||
      authenticatedUser.email ||
      handshakeName ||
      'User';

    const syncResult = this.gameState.upsertSessionUser({
      socketId,
      seatId,
      name: displayName,
      userId: authenticatedUser.id,
      isAuthenticated: true,
    });

    if (syncResult.created || syncResult.changed) {
      return [
        {
          scope: 'all',
          event: 'update-users',
          payload: this.gameState.getSessionUsers(),
        },
      ];
    }

    return [];
  }

  private async syncRoomPlayer(
    currentRoomId: string | undefined,
    socketId: string,
    authenticatedUser: AuthenticatedUser,
  ): Promise<{ seatId: SeatId; events: GatewayEvent[] } | undefined> {
    if (!currentRoomId) {
      return undefined;
    }

    const roomGameState =
      await this.roomService.getRoomGameState(currentRoomId);
    const room = await this.roomService.getRoom(currentRoomId);
    const authenticatedRoomPlayers =
      room?.players.filter(
        (player) => !player.isCOM && player.userId === authenticatedUser.id,
      ) ?? [];
    const roomPlayer =
      authenticatedRoomPlayers.length === 1
        ? authenticatedRoomPlayers[0]
        : null;
    const roomStatePlayer = roomPlayer
      ? (roomGameState
          .getState()
          .players.find((player) => player.seatId === roomPlayer.seatId) ??
        null)
      : null;
    const currentPlayer =
      roomStatePlayer ??
      resolvePlayerByActorId(roomGameState, authenticatedUser.id) ??
      resolvePlayerBySocketId(roomGameState, socketId);

    if (!currentPlayer) {
      return undefined;
    }

    const displayName =
      authenticatedUser.profile?.displayName ||
      authenticatedUser.email ||
      currentPlayer.name;
    const updated = await this.roomService.updatePlayerInRoom(
      currentRoomId,
      currentPlayer.seatId,
      {
        socketId,
        name: displayName,
        userId: authenticatedUser.id,
        isAuthenticated: true,
      },
      {
        type: 'claim',
        userId: authenticatedUser.id,
        transitionId: randomUUID(),
      },
    );
    if (!updated)
      throw new Error('Failed to persist authenticated room player');
    const updatedRoom = await this.roomService.getRoom(currentRoomId);

    const roomEvents: GatewayEvent[] = buildPlayerSyncEvents(
      roomGameState,
      currentRoomId,
      roomGameState.getState().players,
      { room: updatedRoom },
    );

    return { seatId: currentPlayer.seatId, events: roomEvents };
  }
}
