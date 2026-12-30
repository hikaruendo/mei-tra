import { isComPersonalityName } from '@contracts/game';
import { comNumber, type UpdateComPersonalityPayload } from '@contracts/room';
import { Inject, Injectable } from '@nestjs/common';
import { comPersonalityChoices } from '../domain/com/com-personality';
import { allowsRoomAction } from '../domain/room-lifecycle';
import { IRoomService } from '../services/interfaces/room-service.interface';
import type { SeatId } from '../types/identity.types';
import { Room } from '../types/room.types';

@Injectable()
export class UpdateComPersonalityUseCase {
  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
  ) {}

  async execute(
    request: UpdateComPersonalityPayload & { actorSeatId: SeatId },
  ): Promise<{ success: boolean; updatedRoom?: Room; error?: string }> {
    const { personality } = request;
    if (personality !== null && !isComPersonalityName(personality)) {
      return { success: false, error: 'Invalid COM personality' };
    }

    const room = await this.roomService.getRoom(request.roomId);
    if (!room) {
      return { success: false, error: 'Room not found' };
    }

    if (!allowsRoomAction(room, 'edit-lobby')) {
      return {
        success: false,
        error: 'COM personalities can only be changed while waiting',
      };
    }

    if (room.hostSeatId !== request.actorSeatId) {
      return {
        success: false,
        error: 'Only the host can change COM personalities',
      };
    }

    const choices = comPersonalityChoices(room.settings);
    const index = request.comNumber - 1;
    const isSeated = room.players.some(
      ({ isCOM, name }) => isCOM && comNumber(name) === request.comNumber,
    );
    if (!choices || !(index in choices) || !isSeated) {
      return { success: false, error: 'Failed to change the COM personality' };
    }

    choices[index] = personality;
    const updatedRoom = await this.roomService.updateRoom(room.id, {
      settings: { ...room.settings, comPersonalities: choices },
    });

    return updatedRoom
      ? { success: true, updatedRoom }
      : { success: false, error: 'Failed to change the COM personality' };
  }
}
