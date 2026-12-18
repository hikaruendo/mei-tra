import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../../database/supabase.service';
import { toJsonObject } from '../../database/json-value';
import { IGameHistoryRepository } from '../interfaces/game-history.repository.interface';
import {
  CreateGameHistoryEntry,
  GameHistoryEntry,
  GameHistoryQuery,
} from '../../types/game-history.types';
import { asSeatId, isUuid } from '../../types/identity.types';

@Injectable()
export class SupabaseGameHistoryRepository implements IGameHistoryRepository {
  constructor(private readonly database: SupabaseService) {}
  async create(entry: CreateGameHistoryEntry): Promise<GameHistoryEntry> {
    if (entry.actorSeatId && !isUuid(entry.actorSeatId))
      throw new Error('Game history actor must be a canonical seat UUID');
    const { data, error } = await this.database.client.rpc(
      'append_match_event',
      {
        p_room_id: entry.roomId,
        p_match_id: entry.matchId,
        p_sequence_no: entry.sequenceNo,
        p_action: entry.actionType,
        p_actor_seat_id: entry.actorSeatId ?? undefined,
        p_data: toJsonObject(entry.actionData ?? {}),
      },
    );
    if (error) throw new Error(`Failed to append game event: ${error.message}`);
    return this.mapRow(data);
  }
  async findByRoomId(
    roomId: string,
    query?: GameHistoryQuery,
  ): Promise<GameHistoryEntry[]> {
    const { data, error } = await this.database.client.rpc(
      'read_room_game_events',
      { p_room_id: roomId },
    );
    if (error) throw new Error(`Failed to read game events: ${error.message}`);
    if (!Array.isArray(data)) throw new Error('Invalid game event list');
    let entries = data
      .map((row) => this.mapRow(row))
      .filter(
        (e) =>
          (!query?.matchId || e.gameStateId === query.matchId) &&
          (!query?.actionType || e.actionType === query.actionType) &&
          (!query?.actorSeatId || e.actorSeatId === query.actorSeatId) &&
          (!query?.since || e.timestamp >= query.since) &&
          (!query?.until || e.timestamp <= query.until) &&
          (query?.roundNumber === undefined ||
            (e.actionData.context as { roundNumber?: number } | undefined)
              ?.roundNumber === query.roundNumber),
      );
    if (query?.limit && query.limit > 0)
      entries = entries.slice(0, query.limit);
    return entries;
  }
  deleteForFinishedRoomsOutsideRecentLimit(limit: number): Promise<number> {
    void limit; // The archive worker owns verified retention.
    return Promise.resolve(0);
  }
  private mapRow(value: unknown): GameHistoryEntry {
    if (typeof value !== 'object' || value === null || Array.isArray(value))
      throw new Error('Invalid game event');
    const row = value as Record<string, unknown>;
    if (
      typeof row.id !== 'string' ||
      typeof row.room_id !== 'string' ||
      typeof row.game_state_id !== 'string' ||
      typeof row.action_type !== 'string' ||
      typeof row.timestamp !== 'string' ||
      typeof row.action_data !== 'object' ||
      !row.action_data ||
      Array.isArray(row.action_data)
    )
      throw new Error('Invalid game event fields');
    return {
      id: row.id,
      roomId: row.room_id,
      gameStateId: row.game_state_id,
      actionType: row.action_type as GameHistoryEntry['actionType'],
      actorSeatId:
        typeof row.actor_seat_id === 'string'
          ? asSeatId(row.actor_seat_id)
          : null,
      actorKeySnapshot: null,
      actionData: row.action_data as Record<string, unknown>,
      timestamp: new Date(row.timestamp),
    };
  }
}
