import { RoomCache } from '../room-cache';
import { SupabaseRoomRepository } from './supabase-room.repository';
import { SupabaseService } from '../../database/supabase.service';
import { RoomStatus, type Room, type RoomPlayer } from '../../types/room.types';
import { asSeatId } from '../../types/identity.types';
import { readFileSync } from 'fs';
import { join } from 'path';

describe('SupabaseRoomRepository', () => {
  function createRoomRow(
    id: string,
    name: string,
    createdAt: string,
    hostSeatId: string,
  ) {
    return {
      id,
      name,
      host_seat_id: hostSeatId,
      status: RoomStatus.WAITING,
      settings: {
        maxPlayers: 4,
        isPrivate: false,
        password: null,
        pointsToWin: 7,
        allowSpectators: true,
      },
      created_at: createdAt,
      updated_at: createdAt,
      last_activity_at: createdAt,
    };
  }

  function createPlayerRow(
    roomId: string,
    seatId: string,
    joinedAt: string,
    overrides: Partial<{
      user_id: string | null;
      name: string;
      team: number;
      is_ready: boolean;
      is_com: boolean;
      seat_index: number;
    }> = {},
  ) {
    return {
      id: `${roomId}-${seatId}`,
      room_id: roomId,
      user_id: overrides.user_id ?? seatId,
      name: overrides.name ?? seatId,
      team: overrides.team ?? 0,
      is_ready: overrides.is_ready ?? false,
      is_com: overrides.is_com ?? false,
      joined_at: joinedAt,
      seat_index: overrides.seat_index ?? 0,
    };
  }

  it('uses the generated atomic room creation contract', async () => {
    const hostSeatId = asSeatId('11111111-1111-4111-8111-111111111111');
    const room: Room = {
      id: 'room-1',
      name: 'Room 1',
      hostSeatId,
      status: RoomStatus.WAITING,
      players: [],
      settings: {
        maxPlayers: 4,
        isPrivate: false,
        password: null,
        pointsToWin: 8,
        allowSpectators: true,
      },
      createdAt: new Date('2026-08-31T00:00:00.000Z'),
      updatedAt: new Date('2026-08-31T00:00:00.000Z'),
      lastActivityAt: new Date('2026-08-31T00:00:00.000Z'),
    };
    const hostPlayer: RoomPlayer = {
      socketId: 'socket-1',
      seatId: hostSeatId,
      participantKey: 'user-1',
      userId: 'user-1',
      isAuthenticated: true,
      name: 'Host',
      hand: [],
      team: 0,
      isPasser: false,
      hasBroken: false,
      hasRequiredBroken: false,
      isReady: false,
      isHost: true,
      isCOM: false,
      joinedAt: new Date('2026-08-31T00:00:00.000Z'),
    };
    const rpc = jest.fn().mockResolvedValue({
      data: {
        room: createRoomRow(
          room.id,
          room.name,
          room.createdAt.toISOString(),
          hostSeatId,
        ),
        roomPlayer: {
          ...createPlayerRow(
            room.id,
            'unused',
            hostPlayer.joinedAt.toISOString(),
            { user_id: 'user-1', name: 'Host' },
          ),
          id: hostSeatId,
        },
      },
      error: null,
    });
    const repository = new SupabaseRoomRepository(
      {
        client: { rpc },
      } as unknown as SupabaseService,
      new RoomCache(),
    );

    await expect(
      repository.createWithHostSeat(room, hostPlayer, 'transition-1'),
    ).resolves.toMatchObject({ id: 'room-1', hostSeatId });
    expect(rpc).toHaveBeenCalledWith('create_room_with_host_seat_atomic', {
      p_room_id: 'room-1',
      p_room_name: 'Room 1',
      p_host_seat_id: hostSeatId,
      p_host_user_id: 'user-1',
      p_host_name: 'Host',
      p_room_settings: {
        ...room.settings,
        gameMode: 'normal',
        comStrength: 'normal',
      },
      p_points_to_win: 8,
      p_transition_id: 'transition-1',
    });
  });

  it('rejects a malformed atomic room creation payload', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: { room: { id: 'incomplete' }, roomPlayer: null },
      error: null,
    });
    const repository = new SupabaseRoomRepository(
      {
        client: { rpc },
      } as unknown as SupabaseService,
      new RoomCache(),
    );
    const hostSeatId = asSeatId('11111111-1111-4111-8111-111111111111');
    const room = {
      id: 'room-1',
      name: 'Room 1',
      hostSeatId,
      status: RoomStatus.WAITING,
      players: [],
      settings: {
        maxPlayers: 4,
        isPrivate: false,
        password: null,
        pointsToWin: 8,
        allowSpectators: true,
      },
      createdAt: new Date(),
      updatedAt: new Date(),
      lastActivityAt: new Date(),
    };
    const hostPlayer = {
      socketId: 'socket-1',
      seatId: hostSeatId,
      userId: 'user-1',
      isAuthenticated: true,
      name: 'Host',
      hand: [],
      team: 0 as const,
      isPasser: false,
      hasBroken: false,
      hasRequiredBroken: false,
      isReady: false,
      isHost: true,
      joinedAt: new Date(),
    };

    await expect(
      repository.createWithHostSeat(room, hostPlayer, 'transition-1'),
    ).rejects.toThrow(
      'create_room_with_host_seat_atomic returned an invalid payload',
    );
  });

  it('batches room player lookup for findAll and preserves player ordering', async () => {
    const roomsData = [
      createRoomRow(
        'room-2',
        'Second room',
        '2026-04-16T01:00:00.000Z',
        'room-2-player-3',
      ),
      createRoomRow(
        'room-1',
        'First room',
        '2026-04-16T00:00:00.000Z',
        'room-1-player-1',
      ),
    ];
    const roomPlayersData = [
      createPlayerRow('room-1', 'player-1', '2026-04-16T00:00:30.000Z', {
        seat_index: 0,
      }),
      createPlayerRow('room-1', 'player-2', '2026-04-16T00:01:00.000Z', {
        seat_index: 1,
      }),
      createPlayerRow('room-2', 'player-3', '2026-04-16T01:00:30.000Z', {
        seat_index: 0,
      }),
    ];

    const roomsOrder = jest
      .fn()
      .mockResolvedValue({ data: roomsData, error: null });
    const roomsSelect = jest.fn().mockReturnValue({ order: roomsOrder });

    const playerOrderBySeatIndex = jest
      .fn()
      .mockResolvedValue({ data: roomPlayersData, error: null });
    const playerOrderByRoomId = jest.fn().mockReturnValue({
      order: playerOrderBySeatIndex,
    });
    const playerIn = jest.fn().mockReturnValue({ order: playerOrderByRoomId });
    const playersSelect = jest.fn().mockReturnValue({ in: playerIn });

    const from = jest.fn((table: string) => {
      if (table === 'rooms') {
        return { select: roomsSelect };
      }

      if (table === 'room_players') {
        return { select: playersSelect };
      }

      throw new Error(`Unexpected table: ${table}`);
    });

    const supabaseService = {
      client: { from },
    } as unknown as SupabaseService;

    const repository = new SupabaseRoomRepository(
      supabaseService,
      new RoomCache(),
    );

    const rooms = await repository.findAll();

    expect(from).toHaveBeenCalledTimes(2);
    expect(playerIn).toHaveBeenCalledWith('room_id', ['room-2', 'room-1']);
    expect(playerOrderByRoomId).toHaveBeenCalledWith('room_id', {
      ascending: true,
    });
    expect(playerOrderBySeatIndex).toHaveBeenCalledWith('seat_index', {
      ascending: true,
    });
    expect(rooms).toHaveLength(2);
    expect(rooms[0].id).toBe('room-2');
    expect(rooms[0].players.map((player) => player.seatId)).toEqual([
      'room-2-player-3',
    ]);
    expect(rooms[1].players.map((player) => player.seatId)).toEqual([
      'room-1-player-1',
      'room-1-player-2',
    ]);
  });

  it.each([
    ['without teamAssignmentMethod', {}],
    [
      'with the legacy teamAssignmentMethod',
      { teamAssignmentMethod: 'random' },
    ],
    ['with chosen COM personalities', { comPersonalities: ['bold', null] }],
    [
      'with a COM personality this release does not know',
      { comPersonalities: ['later'] },
      { comPersonalities: undefined },
    ],
  ])(
    'reads stored room settings %s',
    async (_label, extraSettings, read: object = {}) => {
      const row = createRoomRow(
        'room-1',
        'Stored room',
        '2026-04-16T00:00:00.000Z',
        'room-1-player-1',
      );
      const storedSettings = { ...row.settings, ...extraSettings };

      const roomSingle = jest.fn().mockResolvedValue({
        data: { ...row, settings: storedSettings },
        error: null,
      });
      const roomEq = jest.fn().mockReturnValue({ single: roomSingle });
      const roomsSelect = jest.fn().mockReturnValue({ eq: roomEq });

      const playerOrderBySeatIndex = jest
        .fn()
        .mockResolvedValue({ data: [], error: null });
      const playerOrderByRoomId = jest.fn().mockReturnValue({
        order: playerOrderBySeatIndex,
      });
      const playerIn = jest
        .fn()
        .mockReturnValue({ order: playerOrderByRoomId });
      const playersSelect = jest.fn().mockReturnValue({ in: playerIn });

      const from = jest.fn((table: string) => {
        if (table === 'rooms') {
          return { select: roomsSelect };
        }

        if (table === 'room_players') {
          return { select: playersSelect };
        }

        throw new Error(`Unexpected table: ${table}`);
      });

      const supabaseService = {
        client: { from },
      } as unknown as SupabaseService;

      const repository = new SupabaseRoomRepository(
        supabaseService,
        new RoomCache(),
      );

      const room = await repository.findById('room-1');

      expect(room?.settings).toEqual({
        ...storedSettings,
        gameMode: 'normal',
        comStrength: 'normal',
        ...read,
      });
    },
  );

  it('lists completed matches by the user without requiring the room to be finished', async () => {
    const matches = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      not: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({
        data: [
          {
            id: 'match-1',
            room_id: 'room-1',
            completed_at: '2026-12-17T13:43:00.000Z',
            winning_team: 0,
            rooms: {
              name: 'Rematch room',
              settings: { teamNames: { 0: 'A', 1: 'B' } },
            },
            game_match_participants: [{ user_id: 'user-1' }],
          },
          {
            id: 'match-without-room',
            room_id: null,
            completed_at: '2026-12-17T10:00:00.000Z',
            winning_team: 1,
            rooms: null,
            game_match_participants: [{ user_id: 'user-1' }],
          },
        ],
        error: null,
      }),
    };
    const from = jest.fn().mockReturnValue(matches);
    const repository = new SupabaseRoomRepository(
      {
        client: { from },
      } as unknown as SupabaseService,
      new RoomCache(),
    );

    const result = await repository.findRecentCompletedMatchesByUserId(
      'user-1',
      10,
    );

    expect(from).toHaveBeenCalledWith('game_matches');
    expect(matches.eq).toHaveBeenCalledWith('status', 'completed');
    expect(matches.eq).toHaveBeenCalledWith(
      'game_match_participants.user_id',
      'user-1',
    );
    expect(matches.eq).not.toHaveBeenCalledWith('rooms.status', 'finished');
    expect(matches.limit).toHaveBeenCalledWith(10);
    expect(result).toEqual([
      {
        matchId: 'match-1',
        roomId: 'room-1',
        roomName: 'Rematch room',
        teamNames: { 0: 'A', 1: 'B' },
        completedAt: new Date('2026-12-17T13:43:00.000Z'),
        winningTeam: 0,
      },
    ]);
  });

  it('derives historical participants through the dedicated match projection', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: [
        {
          room_id: 'room-1',
          seat_id: '11111111-1111-4111-8111-111111111111',
          user_id: 'user-1',
          player_name_snapshot: 'Mobile Player',
          team_snapshot: 1,
          joined_at: '2026-08-15T00:00:00.000Z',
        },
      ],
      error: null,
    });
    const repository = new SupabaseRoomRepository(
      {
        client: { rpc },
      } as unknown as SupabaseService,
      new RoomCache(),
    );
    const people = await repository.findGameParticipants('room-1');
    expect(people[0]).toEqual({
      roomId: 'room-1',
      seatId: '11111111-1111-4111-8111-111111111111',
      userId: 'user-1',
      playerName: 'Mobile Player',
      team: 1,
      joinedAt: new Date('2026-08-15T00:00:00.000Z'),
    });
    expect(rpc).toHaveBeenCalledWith('read_room_match_participants', {
      p_room_id: 'room-1',
    });
  });

  it('installs a room_players trigger so roster RPC writes cannot race account deletion', () => {
    const triggerMigration = readFileSync(
      join(
        __dirname,
        '../../../supabase/migrations/20260806162619_reject_deleting_room_players.sql',
      ),
      'utf8',
    );
    const lockMigration = readFileSync(
      join(
        __dirname,
        '../../../supabase/migrations/20260811121924_remove_legacy_seat_identity.sql',
      ),
      'utf8',
    );
    const migration = `${triggerMigration}\n${lockMigration}`;

    expect(migration).toContain(
      'CREATE TRIGGER reject_deleting_room_player_user',
    );
    expect(migration).toContain('BEFORE INSERT OR UPDATE OF user_id');
    expect(migration).toContain('create trigger reject_deleting_room_host');
    expect(migration).toContain('before insert or update of host_seat_id');
    expect(migration).toContain('account_deletion_started_at is not null');
    expect(migration).toContain("using errcode = 'PT403'");
    expect(migration).toContain(
      'create or replace function public.mark_account_deletion_started',
    );
    expect(migration).toContain('pg_advisory_xact_lock');
    expect(migration).toContain('meitra-account-room-membership');
    expect(migration).toContain('account_deletion_blocked');
    expect(migration).toContain('persist_room_roster_atomic');

    const rosterFunctionStart = lockMigration.indexOf(
      'create or replace function public.persist_room_roster_atomic',
    );
    const rosterFunction = lockMigration.slice(
      rosterFunctionStart,
      lockMigration.indexOf(
        '  select *\n  into current_state',
        rosterFunctionStart,
      ),
    );

    expect(rosterFunction).toContain('select distinct nullif');
    expect(rosterFunction).toContain("player->>'userId'");
    expect(rosterFunction).toContain(
      "where nullif(player->>'userId', '') is not null",
    );
    expect(rosterFunction).toContain('order by 1');
    expect(rosterFunction.match(/pg_advisory_xact_lock/g)).toHaveLength(1);
  });
});

it('binds replay hand access to each match and the authenticated user', async () => {
  const userFilter = jest.fn().mockResolvedValue({
    data: [
      { id: 'match-1', status: 'completed' },
      { id: 'match-2', status: 'in_progress' },
    ],
    error: null,
  });
  const roomFilter = jest.fn().mockReturnValue({ eq: userFilter });
  const select = jest.fn().mockReturnValue({ eq: roomFilter });
  const from = jest.fn().mockReturnValue({ select });
  const repository = new SupabaseRoomRepository(
    {
      client: { from },
    } as unknown as SupabaseService,
    new RoomCache(),
  );
  await expect(
    repository.findHistoryMatchAccessByUser('room', 'user'),
  ).resolves.toEqual([
    { matchId: 'match-1', status: 'completed' },
    { matchId: 'match-2', status: 'in_progress' },
  ]);
  expect(from).toHaveBeenCalledWith('game_matches');
  expect(select).toHaveBeenCalledWith(
    'id, status, game_match_participants!inner(user_id)',
  );
  expect(roomFilter).toHaveBeenCalledWith('room_id', 'room');
  expect(userFilter).toHaveBeenCalledWith(
    'game_match_participants.user_id',
    'user',
  );
  userFilter.mockResolvedValue({ data: null, error: { message: 'offline' } });
  await expect(
    repository.findHistoryMatchAccessByUser('room', 'user'),
  ).rejects.toThrow('Failed to load match history access');
});

describe('findHistoryViewerSeatId', () => {
  const chain = (result: unknown) => {
    const query: Record<string, jest.Mock> = {};
    for (const method of ['select', 'eq', 'filter', 'order']) {
      query[method] = jest.fn().mockReturnValue(query);
    }
    query.limit = jest.fn().mockResolvedValue(result);
    return query;
  };

  it('reads the seat from the match roster, not from the seat position the room has now', async () => {
    const participants = chain({
      data: [{ id: 'participant-1' }],
      error: null,
    });
    // チーム替えの後、この席IDは部屋では別の位置にいる。名簿の席IDをそのまま返す。
    const commits = chain({
      data: [
        {
          roster: [
            { seatId: 'seat-b', seatIndex: 0, participantId: 'com-1' },
            { seatId: 'seat-a', seatIndex: 2, participantId: 'participant-1' },
          ],
        },
      ],
      error: null,
    });
    const from = jest.fn((table: string) =>
      table === 'game_match_participants' ? participants : commits,
    );
    const repository = new SupabaseRoomRepository(
      {
        client: { from },
      } as unknown as SupabaseService,
      new RoomCache(),
    );

    await expect(
      repository.findHistoryViewerSeatId('match-1', 'user'),
    ).resolves.toBe('seat-a');
    expect(participants.eq).toHaveBeenCalledWith('user_id', 'user');
    expect(participants.eq).toHaveBeenCalledWith('controller_type', 'human');
    expect(commits.eq).toHaveBeenCalledWith('action_type', 'state_committed');
    expect(commits.filter).toHaveBeenCalledWith(
      'action_data->roster',
      'cs',
      JSON.stringify([{ participantId: 'participant-1' }]),
    );
  });

  it('returns null when the user had no human seat in the match', async () => {
    const participants = chain({ data: [], error: null });
    const from = jest.fn().mockReturnValue(participants);
    const repository = new SupabaseRoomRepository(
      {
        client: { from },
      } as unknown as SupabaseService,
      new RoomCache(),
    );

    await expect(
      repository.findHistoryViewerSeatId('match-1', 'user'),
    ).resolves.toBeNull();
    expect(from).toHaveBeenCalledTimes(1);
  });
});
