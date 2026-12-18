import { SupabaseGameHistoryRepository } from './supabase-game-history.repository';
import type { SupabaseService } from '../../database/supabase.service';
import { asSeatId } from '../../types/identity.types';
const seat = '20000001-0000-4000-8000-000000000001';
const row = {
  id: 'event-1',
  room_id: 'room-1',
  game_state_id: 'match-1',
  action_type: 'card_played',
  actor_seat_id: seat,
  action_data: { context: { roundNumber: 1 }, card: 'A♠' },
  timestamp: '2026-12-08T00:00:00Z',
};
const setup = (data: unknown) => {
  const rpc = jest.fn().mockResolvedValue({ data, error: null });
  return {
    rpc,
    repository: new SupabaseGameHistoryRepository({
      client: { rpc },
    } as unknown as SupabaseService),
  };
};
describe('public game history projection', () => {
  it('attaches a semantic event to the exact committed match/version instead of inserting a second state log', async () => {
    const { rpc, repository } = setup(row);
    const saved = await repository.create({
      roomId: 'room-1',
      matchId: 'match-1',
      sequenceNo: 3,
      actionType: 'card_played',
      actorSeatId: asSeatId(seat),
      actionData: { card: 'A♠' },
    });
    expect(rpc).toHaveBeenCalledWith(
      'append_match_event',
      expect.objectContaining({
        p_match_id: 'match-1',
        p_sequence_no: 3,
        p_actor_seat_id: seat,
      }),
    );
    expect(saved.gameStateId).toBe('match-1');
    expect(saved.timestamp).toEqual(new Date(row.timestamp));
  });
  it('rejects connection IDs as game actors before persistence', async () => {
    const { rpc, repository } = setup(row);
    await expect(
      repository.create({
        roomId: 'room-1',
        actionType: 'card_played',
        actorSeatId: asSeatId('socket-123'),
      }),
    ).rejects.toThrow('canonical seat UUID');
    expect(rpc).not.toHaveBeenCalled();
  });
  it('filters replay events by round and actor while reading only the dedicated public projection', async () => {
    const { rpc, repository } = setup([
      row,
      {
        ...row,
        id: 'event-2',
        action_data: { context: { roundNumber: 2 }, card: 'K♠' },
      },
    ]);
    const events = await repository.findByRoomId('room-1', {
      roundNumber: 2,
      actorSeatId: asSeatId(seat),
      limit: 1,
    });
    expect(rpc).toHaveBeenCalledWith('read_room_game_events', {
      p_room_id: 'room-1',
    });
    expect(events.map((e) => e.id)).toEqual(['event-2']);
    expect(events[0].actorKeySnapshot).toBeNull();
  });
  it('reads only the events of one match when a rematch shares the room', async () => {
    const { repository } = setup([
      row,
      { ...row, id: 'event-2', game_state_id: 'match-2' },
    ]);
    const events = await repository.findByRoomId('room-1', {
      matchId: 'match-2',
    });
    expect(events.map((event) => event.id)).toEqual(['event-2']);
  });
  it('does not expose or accept a raw private state frame as a replay event', async () => {
    const { repository } = setup([
      {
        state: { playerStates: { secret: { hand: ['A♠'] } } },
        sequence_no: 1,
      },
    ]);
    await expect(repository.findByRoomId('room-1')).rejects.toThrow(
      'Invalid game event fields',
    );
  });
  it('does not prune detailed logs without verified archive progress', async () => {
    const { rpc, repository } = setup([]);
    expect(await repository.deleteForFinishedRoomsOutsideRecentLimit(10)).toBe(
      0,
    );
    expect(rpc).not.toHaveBeenCalled();
  });
});
