import type {
  GameHistoryMatchAccess,
  RecentCompletedMatch,
  RoomMatchPeriod,
} from '../../types/game-history.types';
import {
  Room,
  RoomLifecycleSnapshot,
  RoomMetadataUpdates,
  RoomStatus,
  RoomPlayer,
} from '../../types/room.types';
import type { GameParticipant } from '../../types/game-participant.types';
import type { SeatId } from '../../types/identity.types';

export interface IRoomRepository {
  // Basic CRUD operations
  createWithHostSeat(
    room: Room,
    hostPlayer: RoomPlayer,
    transitionId: string,
  ): Promise<Room>;
  findById(roomId: string): Promise<Room | null>;
  update(roomId: string, updates: RoomMetadataUpdates): Promise<Room | null>;
  prepareRematch(roomId: string): Promise<Room | null>;
  getRoomLifecycleSnapshot(
    roomId: string,
  ): Promise<RoomLifecycleSnapshot | null>;
  delete(roomId: string): Promise<void>;
  findAll(): Promise<Room[]>;

  // Room-specific operations
  findByStatus(status: RoomStatus): Promise<Room[]>;
  findByHostId(hostId: string): Promise<Room[]>;
  findRecentCompletedMatchesByUserId(
    userId: string,
    limit: number,
  ): Promise<RecentCompletedMatch[]>;
  findMatchPeriodsByRoomId(roomId: string): Promise<RoomMatchPeriod[]>;
  findGameParticipants(roomId: string): Promise<GameParticipant[]>;
  findHistoryMatchAccessByUser(
    roomId: string,
    userId: string,
  ): Promise<GameHistoryMatchAccess[]>;
  /** 対局が保存した名簿から、本人がその対局で座った席を読む。 */
  findHistoryViewerSeatId(
    matchId: string,
    userId: string,
  ): Promise<SeatId | null>;
  updateLastActivity(roomId: string): Promise<void>;

  // Cleanup operations
  deleteExpiredRooms(expiryTime: number): Promise<number>;
  findRoomsOlderThan(timestamp: Date): Promise<Room[]>;
}
