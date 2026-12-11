import { toRoomContract } from '../../adapters/room-adapters';
import type { Room } from '../../types/room.types';
import { RoomStatus } from '../../types/room.types';
import { asSeatId } from '../../types/identity.types';
import { availableComStrengths, comStrengthInPlay } from './com-strength';

function room(comStrength?: 'normal' | 'strong'): Room {
  const now = new Date('2026-12-11T00:00:00Z');
  return {
    id: 'room-1',
    name: 'room',
    hostSeatId: asSeatId('s0'),
    status: RoomStatus.WAITING,
    players: [],
    settings: {
      maxPlayers: 4,
      isPrivate: false,
      password: null,
      pointsToWin: 17,
      allowSpectators: true,
      comStrength,
    },
    createdAt: now,
    updatedAt: now,
    lastActivityAt: now,
  } as Room;
}

describe('COM strength switch', () => {
  const original = process.env.COM_SEARCH_ENABLED;
  afterEach(() => {
    process.env.COM_SEARCH_ENABLED = original;
  });

  it('offers つよい and keeps a つよい room つよい only while the switch is on', () => {
    process.env.COM_SEARCH_ENABLED = 'true';
    expect(availableComStrengths()).toEqual(['normal', 'strong']);
    expect(comStrengthInPlay('strong')).toBe('strong');
    expect(toRoomContract(room('strong')).settings.comStrength).toBe('strong');
  });

  it('shows a つよい room as ふつう while the switch is off, because its COMs play the rule moves', () => {
    delete process.env.COM_SEARCH_ENABLED;
    expect(availableComStrengths()).toEqual(['normal']);
    expect(comStrengthInPlay('strong')).toBe('normal');
    expect(toRoomContract(room('strong')).settings.comStrength).toBe('normal');
  });

  it('treats rooms made before the setting as ふつう', () => {
    process.env.COM_SEARCH_ENABLED = 'true';
    expect(comStrengthInPlay(undefined)).toBe('normal');
    expect(toRoomContract(room()).settings.comStrength).toBe('normal');
  });
});
