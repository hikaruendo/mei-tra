import { allowsRoomAction } from '../domain/room-lifecycle';
import { Inject, Injectable } from '@nestjs/common';
import { IRoomService } from '../services/interfaces/room-service.interface';
import { ILeaveRoomUseCase } from './interfaces/leave-room.use-case.interface';
import { BlowState } from '../types/game.types';
import { TransportPlayer } from '../adapters/player-adapters';
import { resolveRoomTransportPlayers } from './helpers/player-resolution.helper';
import type { SeatId } from '../types/identity.types';

export type ModeratePlayerResult =
  | {
      success: true;
      mode: 'remove';
      targetSocketId?: string;
      seatId: SeatId;
      roomDeleted: boolean;
      roomsList: Awaited<ReturnType<IRoomService['listRooms']>>;
      updatedRoom?: Awaited<ReturnType<IRoomService['getRoom']>>;
      updatedPlayers?: TransportPlayer[];
    }
  | {
      success: true;
      mode: 'replace-with-com';
      targetSocketId?: string;
      seatId: SeatId;
      playerName: string;
      message: string;
      blowState: BlowState;
      updatedRoom: NonNullable<Awaited<ReturnType<IRoomService['getRoom']>>>;
      updatedPlayers: TransportPlayer[];
      roomsList: Awaited<ReturnType<IRoomService['listRooms']>>;
    }
  | { success: false; error: string };

@Injectable()
export class ModeratePlayerUseCase {
  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
    @Inject('ILeaveRoomUseCase')
    private readonly leaveRoomUseCase: ILeaveRoomUseCase,
  ) {}

  async execute(request: {
    roomId: string;
    requesterSeatId: SeatId;
    targetSeatId: SeatId;
    action: 'remove' | 'replace-with-com';
    isPlayerIdle: boolean;
  }): Promise<ModeratePlayerResult> {
    const room = await this.roomService.getRoom(request.roomId);
    if (!room) {
      return { success: false, error: 'Room not found' };
    }

    if (room.hostSeatId !== request.requesterSeatId) {
      return { success: false, error: 'Only the host can moderate players' };
    }

    if (request.requesterSeatId === request.targetSeatId) {
      return { success: false, error: 'Host cannot moderate themselves' };
    }

    const targetPlayer = room.players.find(
      (player) => player.seatId === request.targetSeatId,
    );
    if (!targetPlayer || targetPlayer.isCOM) {
      return { success: false, error: 'Target player not found' };
    }

    const roomGameState = await this.roomService.getRoomGameState(
      request.roomId,
    );
    const targetConnectionState = roomGameState.getPlayerConnectionState(
      request.targetSeatId,
    );

    if (request.action === 'remove') {
      if (!allowsRoomAction(room, 'edit-lobby')) {
        return {
          success: false,
          error: 'Players can only be removed in the waiting room',
        };
      }

      const result = await this.leaveRoomUseCase.execute({
        seatId: request.targetSeatId,
        roomId: request.roomId,
      });
      if (!result.success || !result.data) {
        return {
          success: false,
          error: result.errorMessage || 'Failed to remove player',
        };
      }

      const updatedRoom = result.data.roomDeleted
        ? null
        : await this.roomService.getRoom(request.roomId);

      return {
        success: true,
        mode: 'remove',
        targetSocketId: targetConnectionState?.socketId || undefined,
        seatId: result.data.seatId,
        roomDeleted: result.data.roomDeleted,
        roomsList: result.data.roomsList,
        updatedRoom: updatedRoom ?? undefined,
        updatedPlayers: result.data.updatedPlayers,
      };
    }

    const state = roomGameState.getState();
    const targetStatePlayer = state.players.find(
      (player) => player.seatId === request.targetSeatId,
    );
    const canReplaceDisconnected = Boolean(
      allowsRoomAction(room, 'run-game') &&
        targetStatePlayer &&
        !targetConnectionState?.socketId,
    );
    const canReplaceIdle = Boolean(
      allowsRoomAction(room, 'run-game') &&
        targetStatePlayer &&
        request.isPlayerIdle,
    );

    if (!canReplaceDisconnected && !canReplaceIdle) {
      return {
        success: false,
        error:
          'Only disconnected or idle in-game players can be replaced with COM',
      };
    }

    const converted = await this.roomService.convertPlayerToCOM(
      request.roomId,
      request.targetSeatId,
    );
    if (!converted) {
      return { success: false, error: 'Failed to replace player with COM' };
    }
    roomGameState.clearDisconnectTimeout(request.targetSeatId);

    const updatedRoom = await this.roomService.getRoom(request.roomId);
    if (!updatedRoom) {
      return { success: false, error: 'Room not found' };
    }

    return {
      success: true,
      mode: 'replace-with-com',
      targetSocketId: targetConnectionState?.socketId || undefined,
      seatId: request.targetSeatId,
      playerName: targetPlayer.name,
      message: canReplaceIdle
        ? 'Host replaced an unresponsive player with COM'
        : 'Host replaced a disconnected player with COM',
      blowState: roomGameState.getState().blowState,
      updatedRoom,
      updatedPlayers: resolveRoomTransportPlayers(roomGameState, updatedRoom, {
        statePlayers: roomGameState.getState().players,
      }),
      roomsList: await this.roomService.listRooms(),
    };
  }
}
