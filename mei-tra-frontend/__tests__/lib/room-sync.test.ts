import { resolveWaitingRoomSync } from '@meitra/game-client/room-sync';

describe('waiting-room lineage', () => {
  it('accepts a waiting snapshot for the last known match', () => {
    expect(resolveWaitingRoomSync('waiting', 'match-1', 'match-1')).toBe('apply');
  });
  it('accepts a cold-start waiting or ready snapshot', () => {
    expect(resolveWaitingRoomSync('waiting', null, undefined)).toBe('apply');
    expect(resolveWaitingRoomSync('ready', 'match-1', undefined)).toBe('apply');
  });
  it('rejects a waiting snapshot from a different match', () => {
    expect(resolveWaitingRoomSync('waiting', 'match-1', 'match-2')).toBe('ignore');
  });
  it('does not infer an authoritative waiting reset from legacy or active updates', () => {
    expect(resolveWaitingRoomSync('waiting', undefined, 'match-1')).toBeNull();
    expect(resolveWaitingRoomSync('playing', 'match-2', 'match-2')).toBeNull();
  });
});
