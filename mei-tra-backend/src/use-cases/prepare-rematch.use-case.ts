import { Inject, Injectable } from '@nestjs/common';
import {
  allowsRoomAction,
  resolveRoomLifecycle,
} from '../domain/room-lifecycle';
import type { IRoomService } from '../services/interfaces/room-service.interface';
import type { SeatId } from '../types/identity.types';
import type { Room } from '../types/room.types';

@Injectable()
export class PrepareRematchUseCase {
  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
  ) {}

  async execute(request: { roomId: string; actorSeatId: SeatId }): Promise<{
    success: boolean;
    room?: Room;
    error?: string;
  }> {
    const room = await this.roomService.getRoom(request.roomId);
    if (!room) return { success: false, error: 'Room not found' };
    if (room.hostSeatId !== request.actorSeatId) {
      return { success: false, error: 'Only the host can prepare a rematch' };
    }
    if (process.env.ROOM_REMATCH_ENABLED === 'false') {
      return { success: false, error: 'Rematches are disabled' };
    }
    // ACKが届かなかった場合も、同じ待機画面に復帰できる。
    if (resolveRoomLifecycle(room) === 'waiting') {
      const state = await this.roomService.getRoomGameState(room.id);
      await state.loadState(room.id);
      return { success: true, room };
    }
    if (!allowsRoomAction(room, 'prepare-rematch')) {
      return {
        success: false,
        error: 'A rematch can only be prepared after the game ends',
      };
    }
    const prepared = await this.roomService.prepareRematch(room.id);
    return prepared
      ? { success: true, room: prepared }
      : { success: false, error: 'Failed to prepare rematch' };
  }
}
