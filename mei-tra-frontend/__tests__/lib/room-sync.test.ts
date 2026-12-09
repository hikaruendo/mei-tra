import { resolveWaitingRoomSync } from '@meitra/game-client/room-sync';

const waiting = { id: 'room', status: 'waiting' as const };
const current = (matchId: string) => ({ roomId: 'room', matchId });

describe('waiting-room lineage', () => {
  it('accepts a waiting snapshot for the last known match', () => {
    expect(resolveWaitingRoomSync(waiting, 'match-1', current('match-1'))).toBe('apply');
  });
  it('accepts a cold-start waiting or ready snapshot', () => {
    expect(resolveWaitingRoomSync(waiting, null)).toBe('apply');
    expect(resolveWaitingRoomSync({ ...waiting, status: 'ready' }, 'match-1')).toBe('apply');
  });
  it('rejects a waiting snapshot from a different match in the same room', () => {
    expect(resolveWaitingRoomSync(waiting, 'match-1', current('match-2'))).toBe('ignore');
  });
  it('accepts a different room without comparing unrelated match IDs', () => {
    expect(resolveWaitingRoomSync({ ...waiting, id: 'another-room' }, 'match-1', current('match-2'))).toBe('apply');
  });
  it('does not infer an authoritative waiting reset from other updates', () => {
    expect(resolveWaitingRoomSync(waiting, undefined, current('match-1'))).toBeNull();
    expect(resolveWaitingRoomSync({ ...waiting, status: 'playing' }, 'match-2', current('match-2'))).toBeNull();
  });
});
