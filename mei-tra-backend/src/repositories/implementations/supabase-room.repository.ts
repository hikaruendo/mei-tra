import { isComPersonalityChoices } from '@contracts/room';
import type {
  GameHistoryMatchAccess,
  RecentCompletedMatch,
  RoomMatchPeriod,
} from '../../types/game-history.types';
import type { RoomLifecycleSnapshot } from '../../types/room.types';
import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../../database/supabase.service';
import { toJsonObject } from '../../database/json-value';
import { ANY_ROOM, RoomCache } from '../room-cache';
import { IRoomRepository } from '../interfaces/room.repository.interface';
import {
  Room,
  RoomMetadataUpdates,
  RoomStatus,
  RoomPlayer,
  isComStrength,
  isGameMode,
} from '../../types/room.types';
import type { Database } from '../../types/database.generated.types';
import { asSeatId, type SeatId } from '../../types/identity.types';
import type { GameParticipant } from '../../types/game-participant.types';

type GeneratedRoomRow = Database['public']['Tables']['rooms']['Row'];
type RoomRow = Omit<
  GeneratedRoomRow,
  'settings' | 'created_at' | 'updated_at' | 'last_activity_at'
> & {
  settings: Room['settings'];
  created_at: string;
  updated_at: string;
  last_activity_at: string;
};
type RoomUpdate = Database['public']['Tables']['rooms']['Update'];
type GeneratedRoomPlayerRow =
  Database['public']['Tables']['room_players']['Row'];
type RoomPlayerRow = Omit<
  GeneratedRoomPlayerRow,
  'room_id' | 'is_ready' | 'joined_at'
> & {
  room_id: string;
  is_ready: boolean;
  joined_at: string;
};
type GameParticipantRow = {
  room_id: string;
  seat_id: string;
  user_id: string | null;
  player_name_snapshot: string;
  team_snapshot: number | null;
  joined_at: string;
};

interface CreatedRoomWithHostSeat {
  room: RoomRow;
  roomPlayer: RoomPlayerRow;
}

@Injectable()
export class SupabaseRoomRepository implements IRoomRepository {
  private readonly logger = new Logger(SupabaseRoomRepository.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly roomCache: RoomCache,
  ) {}

  private get supabase() {
    return this.supabaseService.client;
  }

  async createWithHostSeat(
    room: Room,
    hostPlayer: RoomPlayer,
    transitionId: string,
  ): Promise<Room> {
    const hostSeatId = hostPlayer.seatId;
    const hostUserId = hostPlayer.userId;
    if (!hostUserId) {
      throw new Error('Authenticated host user is required');
    }

    const { data, error } = await this.supabase.rpc(
      'create_room_with_host_seat_atomic',
      {
        p_room_id: room.id,
        p_room_name: room.name,
        p_host_seat_id: hostSeatId,
        p_host_user_id: hostUserId,
        p_host_name: hostPlayer.name,
        p_room_settings: toJsonObject({
          maxPlayers: room.settings.maxPlayers,
          isPrivate: room.settings.isPrivate,
          password: room.settings.password,
          pointsToWin: room.settings.pointsToWin,
          allowSpectators: room.settings.allowSpectators,
          gameMode: room.settings.gameMode ?? 'normal',
          comStrength: room.settings.comStrength ?? 'normal',
          comPersonalities: room.settings.comPersonalities,
          teamNames: room.settings.teamNames,
        }),
        p_points_to_win: room.settings.pointsToWin,
        p_transition_id: transitionId,
      },
    );

    if (error) {
      this.logger.error('Failed to create room with host seat:', error);
      throw new Error(`Failed to create room with host seat: ${error.message}`);
    }

    const created = this.parseCreatedRoomWithHostSeat(data);
    return this.mapDatabaseToRoom(created.room, [
      this.mapDatabaseToPlayer(created.roomPlayer),
    ]);
  }

  findById(roomId: string): Promise<Room | null> {
    return this.roomCache.getOrLoad(roomId, () => this.readById(roomId));
  }

  private async readById(roomId: string): Promise<Room | null> {
    try {
      const { data: roomData, error: roomError } = await this.supabase
        .from('rooms')
        .select('*')
        .eq('id', roomId)
        .single();

      if (roomError) {
        if (roomError.code === 'PGRST116') {
          return null; // Room not found
        }
        throw new Error(`Failed to fetch room: ${roomError.message}`);
      }

      const playersByRoomId = await this.fetchPlayersByRoomIds([roomId]);
      const players = playersByRoomId.get(roomId) ?? [];
      return this.mapDatabaseToRoom(roomData, players);
    } catch (error) {
      this.logger.error('Error finding room by ID:', error);
      throw error;
    }
  }

  async getRoomLifecycleSnapshot(
    roomId: string,
  ): Promise<RoomLifecycleSnapshot | null> {
    const { data, error } = await this.supabase
      .from('rooms')
      .select('status, game_matches(id, started_at)')
      .eq('id', roomId)
      .order('started_at', {
        referencedTable: 'game_matches',
        ascending: false,
      })
      .order('id', { referencedTable: 'game_matches', ascending: false })
      .limit(1, { referencedTable: 'game_matches' })
      .maybeSingle();
    if (error)
      throw new Error(`Failed to load room lifecycle: ${error.message}`);
    return data
      ? {
          status: data.status as RoomStatus,
          latestMatchId: data.game_matches[0]?.id ?? null,
        }
      : null;
  }

  async prepareRematch(roomId: string): Promise<Room | null> {
    const { data, error } = await this.roomCache.write(roomId, () =>
      this.supabase
        .from('rooms')
        .update({
          status: RoomStatus.WAITING,
          last_activity_at: new Date().toISOString(),
        })
        .eq('id', roomId)
        .eq('status', RoomStatus.FINISHED)
        .select()
        .maybeSingle(),
    );
    if (error) throw new Error(`Failed to prepare rematch: ${error.message}`);
    if (!data) return null;
    const players = await this.fetchPlayersByRoomIds([roomId]);
    return this.mapDatabaseToRoom(data, players.get(roomId) ?? []);
  }

  async update(
    roomId: string,
    updates: RoomMetadataUpdates,
  ): Promise<Room | null> {
    try {
      const updateData: Partial<RoomUpdate> = {};

      if (updates.name) updateData.name = updates.name;
      if (updates.settings) {
        updateData.settings = toJsonObject({ ...updates.settings });
      }
      if (updates.lastActivityAt)
        updateData.last_activity_at = updates.lastActivityAt.toISOString();

      const { data, error } = await this.roomCache.write(roomId, () =>
        this.supabase
          .from('rooms')
          .update(updateData)
          .eq('id', roomId)
          .select()
          .single(),
      );

      if (error) {
        throw new Error(`Failed to update room: ${error.message}`);
      }

      const playersByRoomId = await this.fetchPlayersByRoomIds([roomId]);
      const players = playersByRoomId.get(roomId) ?? [];
      return this.mapDatabaseToRoom(data, players);
    } catch (error) {
      this.logger.error('Error updating room:', error);
      throw error;
    }
  }

  async delete(roomId: string): Promise<void> {
    try {
      const { error } = await this.roomCache.write(roomId, () =>
        this.supabase.from('rooms').delete().eq('id', roomId),
      );

      if (error) {
        throw new Error(`Failed to delete room: ${error.message}`);
      }
    } catch (error) {
      this.logger.error('Error deleting room:', error);
      throw error;
    }
  }

  async findAll(): Promise<Room[]> {
    try {
      const { data: roomsData, error: roomsError } = await this.supabase
        .from('rooms')
        .select('*')
        .order('created_at', { ascending: false });

      if (roomsError) {
        throw new Error(`Failed to fetch rooms: ${roomsError.message}`);
      }

      return this.mapRoomsWithPlayers(roomsData);
    } catch (error) {
      this.logger.error('Error finding all rooms:', error);
      throw error;
    }
  }

  async findByStatus(status: RoomStatus): Promise<Room[]> {
    try {
      const { data: roomsData, error } = await this.supabase
        .from('rooms')
        .select('*')
        .eq('status', status)
        .order('created_at', { ascending: false });

      if (error) {
        throw new Error(`Failed to fetch rooms by status: ${error.message}`);
      }

      return this.mapRoomsWithPlayers(roomsData);
    } catch (error) {
      this.logger.error('Error finding rooms by status:', error);
      throw error;
    }
  }

  async findByHostId(hostId: string): Promise<Room[]> {
    try {
      const { data: roomsData, error } = await this.supabase
        .from('rooms')
        .select('*')
        .eq('host_seat_id', hostId)
        .order('created_at', { ascending: false });

      if (error) {
        throw new Error(`Failed to fetch rooms by host: ${error.message}`);
      }

      return this.mapRoomsWithPlayers(roomsData);
    } catch (error) {
      this.logger.error('Error finding rooms by host ID:', error);
      throw error;
    }
  }

  async findRecentCompletedMatchesByUserId(
    userId: string,
    limit: number,
  ): Promise<RecentCompletedMatch[]> {
    // 部屋の状態は見ない。再戦が続いている部屋でも、終わった対局は履歴に出す。
    const { data, error } = await this.supabase
      .from('game_matches')
      .select(
        'id, room_id, completed_at, winning_team, rooms!inner(name, settings), game_match_participants!inner(user_id)',
      )
      .eq('status', 'completed')
      .not('completed_at', 'is', null)
      .eq('game_match_participants.user_id', userId)
      .order('completed_at', { ascending: false })
      .order('id', { ascending: true })
      .limit(Math.min(Math.max(limit, 1), 100));
    if (error)
      throw new Error(
        `Failed to fetch recent completed matches by user: ${error.message}`,
      );
    return (data ?? []).flatMap((match): RecentCompletedMatch[] => {
      const room = match.rooms as
        | { name: string; settings: unknown }
        | null
        | undefined;
      if (!room || !match.room_id || !match.completed_at) return [];
      const settings = this.isRecord(room.settings) ? room.settings : {};
      return [
        {
          matchId: match.id,
          roomId: match.room_id,
          roomName: room.name,
          teamNames: this.isRecord(settings.teamNames)
            ? (settings.teamNames as RecentCompletedMatch['teamNames'])
            : undefined,
          completedAt: new Date(match.completed_at),
          winningTeam: match.winning_team,
        },
      ];
    });
  }

  async findMatchPeriodsByRoomId(roomId: string): Promise<RoomMatchPeriod[]> {
    const { data, error } = await this.supabase
      .from('game_matches')
      .select('id, status, started_at, completed_at')
      .eq('room_id', roomId)
      .order('started_at', { ascending: true })
      .order('id', { ascending: true });
    if (error)
      throw new Error(`Failed to load room match periods: ${error.message}`);
    return (data ?? []).map((match) => ({
      matchId: match.id,
      status: match.status as RoomMatchPeriod['status'],
      startedAt: new Date(match.started_at),
      completedAt: match.completed_at ? new Date(match.completed_at) : null,
    }));
  }

  async findHistoryMatchAccessByUser(
    roomId: string,
    userId: string,
  ): Promise<GameHistoryMatchAccess[]> {
    const { data, error } = await this.supabase
      .from('game_matches')
      .select('id, status, game_match_participants!inner(user_id)')
      .eq('room_id', roomId)
      .eq('game_match_participants.user_id', userId);
    if (error)
      throw new Error(`Failed to load match history access: ${error.message}`);
    return (data ?? []).map((match) => ({
      matchId: match.id,
      status: match.status as GameHistoryMatchAccess['status'],
    }));
  }

  async findHistoryViewerSeatId(
    matchId: string,
    userId: string,
  ): Promise<SeatId | null> {
    // 席の位置はチーム替えで動くので、位置でなく対局が保存した名簿の席IDを使う。
    const { data: participants, error } = await this.supabase
      .from('game_match_participants')
      .select('id')
      .eq('match_id', matchId)
      .eq('user_id', userId)
      .eq('controller_type', 'human')
      .order('joined_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(1);
    if (error)
      throw new Error(`Failed to load match participant: ${error.message}`);
    const participantId = participants?.[0]?.id;
    if (!participantId) return null;

    const { data: commits, error: rosterError } = await this.supabase
      .from('game_history')
      .select('roster:action_data->roster')
      .eq('match_id', matchId)
      .eq('action_type', 'state_committed')
      .filter('action_data->roster', 'cs', JSON.stringify([{ participantId }]))
      .order('timestamp', { ascending: true })
      .limit(1);
    if (rosterError)
      throw new Error(`Failed to load match roster: ${rosterError.message}`);
    const roster: unknown = commits?.[0]?.roster;
    const seats: unknown[] = Array.isArray(roster) ? roster : [];
    const entry = seats.find(
      (seat) => this.isRecord(seat) && seat.participantId === participantId,
    );
    return this.isRecord(entry) && typeof entry.seatId === 'string'
      ? asSeatId(entry.seatId)
      : null;
  }

  async findGameParticipants(roomId: string): Promise<GameParticipant[]> {
    const { data, error } = await this.supabase.rpc(
      'read_room_match_participants',
      { p_room_id: roomId },
    );

    if (error) {
      throw new Error(`Failed to fetch game participants: ${error.message}`);
    }

    return ((data ?? []) as unknown as GameParticipantRow[]).map(
      (participant) => ({
        roomId: participant.room_id,
        seatId: asSeatId(participant.seat_id),
        userId: participant.user_id,
        playerName: participant.player_name_snapshot,
        team:
          participant.team_snapshot === 0 || participant.team_snapshot === 1
            ? participant.team_snapshot
            : null,
        joinedAt: new Date(participant.joined_at),
      }),
    );
  }

  async updateLastActivity(roomId: string): Promise<void> {
    try {
      const { error } = await this.roomCache.write(roomId, () =>
        this.supabase
          .from('rooms')
          .update({ last_activity_at: new Date().toISOString() })
          .eq('id', roomId),
      );

      if (error) {
        throw new Error(`Failed to update last activity: ${error.message}`);
      }
    } catch (error) {
      this.logger.error('Error updating last activity:', error);
      throw error;
    }
  }

  async deleteExpiredRooms(expiryTime: number): Promise<number> {
    try {
      const expiryDate = new Date(Date.now() - expiryTime);

      const { data, error } = await this.roomCache.write(ANY_ROOM, () =>
        this.supabase
          .from('rooms')
          .delete()
          .lt('last_activity_at', expiryDate.toISOString())
          .select('id'),
      );

      if (error) {
        throw new Error(`Failed to delete expired rooms: ${error.message}`);
      }

      return data?.length || 0;
    } catch (error) {
      this.logger.error('Error deleting expired rooms:', error);
      throw error;
    }
  }

  async findRoomsOlderThan(timestamp: Date): Promise<Room[]> {
    try {
      const { data: roomsData, error } = await this.supabase
        .from('rooms')
        .select('*')
        .lt('last_activity_at', timestamp.toISOString());

      if (error) {
        throw new Error(`Failed to find old rooms: ${error.message}`);
      }

      return this.mapRoomsWithPlayers(roomsData);
    } catch (error) {
      this.logger.error('Error finding old rooms:', error);
      throw error;
    }
  }

  private parseCreatedRoomWithHostSeat(data: unknown): CreatedRoomWithHostSeat {
    if (
      !this.isRecord(data) ||
      !this.isRoomRow(data.room) ||
      !this.isRoomPlayerRow(data.roomPlayer)
    ) {
      throw new Error(
        'create_room_with_host_seat_atomic returned an invalid payload',
      );
    }

    return { room: data.room, roomPlayer: data.roomPlayer };
  }

  private isRoomRow(value: unknown): value is RoomRow {
    return (
      this.isRecord(value) &&
      typeof value.id === 'string' &&
      typeof value.name === 'string' &&
      (typeof value.host_seat_id === 'string' || value.host_seat_id === null) &&
      (value.status === 'waiting' ||
        value.status === 'ready' ||
        value.status === 'playing' ||
        value.status === 'finished' ||
        value.status === 'abandoned') &&
      this.isRoomSettings(value.settings) &&
      typeof value.created_at === 'string' &&
      typeof value.updated_at === 'string' &&
      typeof value.last_activity_at === 'string'
    );
  }

  private isRoomPlayerRow(value: unknown): value is RoomPlayerRow {
    return (
      this.isRecord(value) &&
      typeof value.id === 'string' &&
      typeof value.room_id === 'string' &&
      typeof value.name === 'string' &&
      typeof value.team === 'number' &&
      typeof value.is_ready === 'boolean' &&
      typeof value.is_com === 'boolean' &&
      typeof value.joined_at === 'string' &&
      typeof value.seat_index === 'number' &&
      (typeof value.user_id === 'string' || value.user_id === null)
    );
  }

  private isRoomSettings(value: unknown): value is RoomRow['settings'] {
    return (
      this.isRecord(value) &&
      typeof value.maxPlayers === 'number' &&
      typeof value.isPrivate === 'boolean' &&
      (typeof value.password === 'string' || value.password === null) &&
      typeof value.pointsToWin === 'number' &&
      typeof value.allowSpectators === 'boolean' &&
      (value.gameMode === undefined || isGameMode(value.gameMode)) &&
      (value.comStrength === undefined || isComStrength(value.comStrength)) &&
      (value.teamNames === undefined || this.isRecord(value.teamNames))
    );
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private mapDatabaseToRoom(rawRoom: unknown, players: RoomPlayer[]): Room {
    if (!this.isRoomRow(rawRoom)) {
      throw new Error('Room has invalid persisted data');
    }
    const dbRoom = rawRoom;
    const hostSeatId = dbRoom.host_seat_id ?? players[0]?.seatId;
    if (!hostSeatId) {
      throw new Error(`Room ${dbRoom.id} has no canonical host seat`);
    }
    const canonicalPlayers = players.map((player) => ({
      ...player,
      isHost: player.seatId === hostSeatId,
    }));
    return {
      id: dbRoom.id,
      name: dbRoom.name,
      hostSeatId: asSeatId(hostSeatId),
      status: dbRoom.status as RoomStatus,
      players: canonicalPlayers,
      settings: {
        ...dbRoom.settings,
        gameMode: dbRoom.settings.gameMode ?? 'normal',
        comStrength: dbRoom.settings.comStrength ?? 'normal',
        // A later release may have saved names this one does not know. The room
        // still opens, and its COMs get the personalities the server deals.
        comPersonalities: isComPersonalityChoices(
          dbRoom.settings.comPersonalities,
        )
          ? dbRoom.settings.comPersonalities
          : undefined,
      },
      createdAt: new Date(dbRoom.created_at),
      updatedAt: new Date(dbRoom.updated_at),
      lastActivityAt: new Date(dbRoom.last_activity_at),
    };
  }

  private async mapRoomsWithPlayers(roomsData: unknown[]): Promise<Room[]> {
    const parsedRooms = roomsData.map((room) => {
      if (!this.isRoomRow(room)) {
        throw new Error('Room has invalid persisted data');
      }
      return room;
    });
    const playersByRoomId = await this.fetchPlayersByRoomIds(
      parsedRooms.map((room) => room.id),
    );

    return parsedRooms.map((roomData) =>
      this.mapDatabaseToRoom(roomData, playersByRoomId.get(roomData.id) ?? []),
    );
  }

  private async fetchPlayersByRoomIds(
    roomIds: string[],
  ): Promise<Map<string, RoomPlayer[]>> {
    const playersByRoomId = new Map<string, RoomPlayer[]>();

    for (const roomId of roomIds) {
      playersByRoomId.set(roomId, []);
    }

    if (roomIds.length === 0) {
      return playersByRoomId;
    }

    const { data: playersData, error } = await this.supabase
      .from('room_players')
      .select('*')
      .in('room_id', roomIds)
      .order('room_id', { ascending: true })
      .order('seat_index', { ascending: true });

    if (error) {
      throw new Error(`Failed to fetch room players: ${error.message}`);
    }

    for (const dbPlayer of playersData ?? []) {
      if (!this.isRoomPlayerRow(dbPlayer)) {
        throw new Error(
          `Room player ${dbPlayer.id} has invalid persisted data`,
        );
      }
      const players = playersByRoomId.get(dbPlayer.room_id);
      if (players) {
        players.push(this.mapDatabaseToPlayer(dbPlayer));
      }
    }

    return playersByRoomId;
  }

  private mapDatabaseToPlayer(rawPlayer: GeneratedRoomPlayerRow): RoomPlayer {
    if (!this.isRoomPlayerRow(rawPlayer)) {
      throw new Error(`Room player ${rawPlayer.id} has invalid persisted data`);
    }
    const dbPlayer = rawPlayer;
    const seatId = asSeatId(dbPlayer.id);
    return {
      socketId: '',
      seatId: asSeatId(seatId),
      participantKey: dbPlayer.user_id ?? dbPlayer.id,
      userId: dbPlayer.user_id ?? undefined,
      isAuthenticated: Boolean(dbPlayer.user_id),
      name: dbPlayer.name,
      hand: [],
      team: dbPlayer.team as 0 | 1,
      isPasser: false,
      hasBroken: false,
      hasRequiredBroken: false,
      isReady: dbPlayer.is_ready,
      isHost: false,
      isCOM: dbPlayer.is_com,
      joinedAt: new Date(dbPlayer.joined_at),
      seatIndex: dbPlayer.seat_index,
    };
  }
}
