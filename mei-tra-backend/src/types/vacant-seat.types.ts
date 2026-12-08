import type { SeatId } from '@contracts/ids';
import type { RoomPlayer } from './room.types';

export interface VacantSeatSnapshot {
  roomPlayer: RoomPlayer;
}

export type RoomVacantSeats = Record<SeatId, VacantSeatSnapshot>;

export type VacantSeats = Record<string, RoomVacantSeats>;
