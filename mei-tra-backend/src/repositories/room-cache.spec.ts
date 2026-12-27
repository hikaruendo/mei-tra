import type { SupabaseService } from '../database/supabase.service';
import { asMatchId } from '../types/identity.types';
import type { GameState } from '../types/game.types';
import type { Room } from '../types/room.types';
import { SupabaseGameStateRepository } from './implementations/supabase-game-state.repository';
import { SupabaseRoomRepository } from './implementations/supabase-room.repository';
import { SupabaseUserProfileRepository } from './implementations/supabase-user-profile.repository';
import { ANY_ROOM, RoomCache } from './room-cache';

const roomId = '00000000-0000-4000-8000-000000000001';
const hostSeatId = '00000000-0000-4000-8000-000000000011';
const otherSeatId = '00000000-0000-4000-8000-000000000012';
const matchId = asMatchId('00000000-0000-4000-8000-000000000021');
const timestamp = '2026-12-27T00:00:00.000Z';

const seatRow = (id: string, seatIndex: number, userId: string | null) => ({
  id,
  room_id: roomId,
  user_id: userId,
  name: userId ?? 'COM',
  team: seatIndex % 2,
  is_ready: true,
  is_com: userId === null,
  joined_at: timestamp,
  seat_index: seatIndex,
});

function createDatabase(status = 'playing') {
  const database = {
    room: {
      id: roomId,
      name: 'Room',
      host_seat_id: hostSeatId,
      status,
      settings: {
        maxPlayers: 4,
        isPrivate: false,
        password: null,
        pointsToWin: 5,
        allowSpectators: true,
        gameMode: 'normal',
        comStrength: 'normal',
      },
      created_at: timestamp,
      updated_at: timestamp,
      last_activity_at: timestamp,
    },
    players: [
      seatRow(hostSeatId, 0, 'user-1'),
      seatRow(otherSeatId, 1, 'user-2'),
    ],
  };
  const reads = { rooms: 0, room_players: 0 };
  const gameStateRow = {
    id: 'state-1',
    room_id: roomId,
    match_id: matchId,
    state_data: { identitySchemaVersion: 2 },
    current_seat_id: null,
    winning_team: null,
    game_phase: 'play',
    round_number: 1,
    points_to_win: 5,
    team_scores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
    team_score_records: { 0: [], 1: [] },
    version: 1,
    created_at: timestamp,
    updated_at: timestamp,
  };
  let rpcError: { message: string } | null = null;
  const rpc = jest.fn((name: string) =>
    Promise.resolve(
      rpcError
        ? { data: null, error: rpcError }
        : {
            data:
              name === 'persist_room_roster_atomic'
                ? { ...gameStateRow, roomPlayers: database.players }
                : name === 'anonymize_account_references'
                  ? { anonymized_room_player_count: 1 }
                  : gameStateRow,
            error: null,
          },
    ),
  );
  const from = jest.fn((table: 'rooms' | 'room_players') => {
    const result = () => {
      reads[table] += 1;
      return Promise.resolve({
        data: structuredClone(
          table === 'rooms' ? database.room : database.players,
        ),
        error: null,
      });
    };
    const query: Record<string, unknown> = {
      single: result,
      maybeSingle: result,
      then: (...handlers: Parameters<Promise<unknown>['then']>) =>
        result().then(...handlers),
    };
    for (const method of [
      'select',
      'eq',
      'in',
      'lt',
      'order',
      'update',
      'delete',
    ])
      query[method] = () => query;
    return query;
  });
  const service = { client: { from, rpc } } as unknown as SupabaseService;
  const cache = new RoomCache();
  return {
    database,
    reads,
    failRpc: () => (rpcError = { message: 'connection lost' }),
    rooms: new SupabaseRoomRepository(service, cache),
    states: new SupabaseGameStateRepository(service, cache),
    profiles: new SupabaseUserProfileRepository(service, cache),
  };
}

type Repositories = ReturnType<typeof createDatabase>;

const createState = (overrides: Partial<GameState> = {}): GameState => ({
  matchId,
  players: [],
  currentSeatId: null,
  gamePhase: 'play',
  deck: [],
  teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
  teamScoreRecords: { 0: [], 1: [] },
  blowState: {
    currentTrump: null,
    currentHighestDeclaration: null,
    declarations: [],
    actionHistory: [],
    lastPasserSeatId: null,
    isRoundCancelled: false,
    currentBlowIndex: 0,
  },
  roundNumber: 1,
  pointsToWin: 5,
  ...overrides,
});

describe('room reads during a match', () => {
  it('reads the room once however many moves are saved', async () => {
    const { rooms, states, reads } = createDatabase();

    for (let move = 0; move < 5; move += 1) {
      const room = await rooms.findById(roomId);
      expect(room?.players).toHaveLength(2);
      const saved = await states.update(roomId, createState());
      expect(saved?.players.map((player) => player.seatId)).toEqual([
        hostSeatId,
        otherSeatId,
      ]);
    }

    expect(reads).toEqual({ rooms: 1, room_players: 1 });
  });

  it('gives each caller its own copy', async () => {
    const { rooms } = createDatabase();
    const first = (await rooms.findById(roomId))!;
    first.players[0].name = 'edited before saving';
    first.settings.pointsToWin = 99;
    const second = (await rooms.findById(roomId))!;
    second.players.pop();

    const third = await rooms.findById(roomId);
    expect(third?.players.map((player) => player.name)).toEqual([
      'user-1',
      'user-2',
    ]);
    expect(third?.settings.pointsToWin).toBe(5);
    expect(third?.lastActivityAt).toEqual(new Date(timestamp));
  });
});

describe('room changes reach the next read', () => {
  const persistRoster = async ({ rooms, states }: Repositories) => {
    const room = (await rooms.findById(roomId))!;
    await states.persistRoomRoster(roomId, room.players, createState());
  };
  const seats: [string, (repositories: Repositories) => void][] = [
    [
      'a player leaves and COM takes the seat',
      ({ database }) => (database.players[1] = seatRow(otherSeatId, 1, null)),
    ],
    [
      'a returning player takes the seat back from COM',
      ({ database }) =>
        (database.players[1] = seatRow(otherSeatId, 1, 'user-2')),
    ],
    [
      'someone joins in the middle of the match',
      ({ database }) =>
        (database.players[1] = seatRow(otherSeatId, 1, 'user-3')),
    ],
    [
      'the host changes',
      ({ database }) => (database.room.host_seat_id = otherSeatId),
    ],
  ];

  it.each(seats)('when %s', async (_label, change) => {
    const repositories = createDatabase();
    await repositories.rooms.findById(roomId);
    change(repositories);
    await persistRoster(repositories);

    const room = await repositories.rooms.findById(roomId);
    expect(room?.hostSeatId).toBe(repositories.database.room.host_seat_id);
    expect(
      room?.players.map(({ userId, isCOM }) => [userId ?? null, isCOM]),
    ).toEqual(
      repositories.database.players.map((row) => [row.user_id, row.is_com]),
    );
  });

  const writes: [string, string, (r: Repositories) => Promise<unknown>][] = [
    ['settings are updated', 'waiting', (r) => r.rooms.update(roomId, {})],
    [
      'the match starts',
      'ready',
      (r) => r.states.update(roomId, createState()),
    ],
    [
      'the match finishes',
      'playing',
      (r) =>
        r.states.update(
          roomId,
          createState({
            gameOver: {
              winner: 'Team 0',
              winningTeam: 0,
              finalScores: {
                0: { play: 0, total: 5 },
                1: { play: 0, total: 0 },
              },
            },
          }),
        ),
    ],
    [
      'a rematch is prepared',
      'finished',
      (r) => r.rooms.prepareRematch(roomId),
    ],
    ['the match is reset', 'playing', (r) => r.states.delete(roomId)],
    ['the room is deleted', 'finished', (r) => r.rooms.delete(roomId)],
    ['old rooms are deleted', 'finished', (r) => r.rooms.deleteExpiredRooms(0)],
    [
      'the activity time moves',
      'playing',
      (r) => r.rooms.updateLastActivity(roomId),
    ],
    [
      'an account is deleted',
      'finished',
      (r) => r.profiles.anonymizeAccountReferences('user-2'),
    ],
  ];

  it.each(writes)('when %s', async (_label, status, write) => {
    const repositories = createDatabase(status);
    await repositories.rooms.findById(roomId);
    await write(repositories);
    repositories.database.room.name = 'Changed';

    const room = await repositories.rooms.findById(roomId);
    expect(room?.name).toBe('Changed');
  });

  it.each<[string, (r: Repositories) => Promise<unknown>]>([
    ['a move', (r) => r.states.update(roomId, createState())],
    [
      'a seat change',
      (r) => r.states.persistRoomRoster(roomId, [], createState()),
    ],
  ])('when saving %s fails but may be committed', async (_label, write) => {
    const repositories = createDatabase();
    await repositories.rooms.findById(roomId);
    repositories.failRpc();
    await expect(write(repositories)).rejects.toThrow('connection lost');
    repositories.database.room.name = 'Changed';

    const room = await repositories.rooms.findById(roomId);
    expect(room?.name).toBe('Changed');
  });
});

describe('RoomCache', () => {
  const room = { id: roomId, name: 'before' } as Room;

  afterEach(() => {
    delete process.env.ROOM_CACHE_TTL_MS;
    jest.useRealTimers();
  });

  const load = (value: Room) => () => Promise.resolve(value);
  const after = { id: roomId, name: 'after' } as Room;

  it('reads the database while a seat change is being saved', async () => {
    const cache = new RoomCache();
    await cache.getOrLoad(roomId, load(room));
    let answer!: (value: { error: null }) => void;
    const writing = cache.write(
      roomId,
      () => new Promise<{ error: null }>((resolve) => (answer = resolve)),
    );

    // Committed, but the answer has not arrived yet.
    await expect(cache.getOrLoad(roomId, load(after))).resolves.toEqual(after);
    expect(cache.get(roomId)).toBeNull();

    answer({ error: null });
    await writing;
    await cache.getOrLoad(roomId, load(after));
    expect(cache.get(roomId)).toEqual(after);
  });

  it.each([roomId, ANY_ROOM])(
    'does not keep a read that a write to %s overtook',
    async (target) => {
      const cache = new RoomCache();
      let finishRead!: (value: Room) => void;
      const reading = cache.getOrLoad(
        roomId,
        () => new Promise((resolve) => (finishRead = resolve)),
      );
      await cache.write(target, () => Promise.resolve({ error: null }));
      finishRead(room);
      await reading;

      expect(cache.get(roomId)).toBeNull();
    },
  );

  it.each<[string, () => Promise<{ error: unknown }>]>([
    ['returns an error', () => Promise.resolve({ error: 'connection lost' })],
    ['throws', () => Promise.reject(new Error('connection lost'))],
  ])('keeps reading for a while after a write %s', async (_label, run) => {
    jest.useFakeTimers();
    const cache = new RoomCache();
    await cache.write(roomId, run).catch(() => undefined);

    // The write may still be committed after this read.
    await cache.getOrLoad(roomId, load(room));
    await expect(cache.getOrLoad(roomId, load(after))).resolves.toEqual(after);

    jest.advanceTimersByTime(30_000);
    await cache.getOrLoad(roomId, load(after));
    expect(cache.get(roomId)).toEqual(after);
  });

  it('does not remember that a room was missing', async () => {
    const cache = new RoomCache();
    await cache.getOrLoad(roomId, () => Promise.resolve(null));
    await expect(
      cache.getOrLoad(roomId, () => Promise.resolve(room)),
    ).resolves.toEqual(room);
  });

  it('reads again after the time limit', async () => {
    jest.useFakeTimers();
    const cache = new RoomCache();
    const load = jest.fn().mockResolvedValue(room);
    await cache.getOrLoad(roomId, load);
    jest.advanceTimersByTime(29_999);
    await cache.getOrLoad(roomId, load);
    expect(load).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    await cache.getOrLoad(roomId, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('always reads when ROOM_CACHE_TTL_MS is 0', async () => {
    process.env.ROOM_CACHE_TTL_MS = '0';
    const cache = new RoomCache();
    const load = jest.fn().mockResolvedValue(room);
    await cache.getOrLoad(roomId, load);
    await cache.getOrLoad(roomId, load);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
