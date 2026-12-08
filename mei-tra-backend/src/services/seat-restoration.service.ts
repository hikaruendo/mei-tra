import { Injectable } from '@nestjs/common';
import type { Room } from '../types/room.types';
import { GameStateService } from './game-state.service';
import type { VacantSeats } from '../types/vacant-seat.types';
import { asSeatId, type SeatId } from '../types/identity.types';
import { stageRoomSeat } from '../domain/room-roster';

@Injectable()
export class SeatRestorationService {
  async restorePlayerFromVacantSeat(
    roomId: string,
    targetSeatId: SeatId,
    room: Room,
    gameState: GameStateService,
    vacantSeats: VacantSeats,
  ): Promise<boolean> {
    const vacant = vacantSeats[roomId];
    const entry = Object.entries(vacant ?? {}).find(
      ([, data]) => data.roomPlayer.seatId === targetSeatId,
    );
    if (!entry) return false;
    const [vacantSeatId, data] = entry;
    const current = room.players.find(
      (player) => player.seatId === vacantSeatId,
    );
    if (!current?.isCOM) return false;
    stageRoomSeat(room, {
      ...data.roomPlayer,
      socketId: '',
      seatId: current.seatId,
      joinedAt: new Date(data.roomPlayer.joinedAt),
    });
    await gameState.commitRosterTransition(room);
    delete vacant[asSeatId(vacantSeatId)];
    if (Object.keys(vacant).length === 0) delete vacantSeats[roomId];
    return true;
  }
}
