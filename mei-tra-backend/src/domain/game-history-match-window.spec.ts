import {
  matchHistoryWindow,
  withinMatchWindow,
} from './game-history-match-window';
import type { RoomMatchPeriod } from '../types/game-history.types';

const at = (iso: string) => new Date(iso);

describe('matchHistoryWindow', () => {
  const first: RoomMatchPeriod = {
    matchId: 'm1',
    status: 'completed',
    startedAt: at('2026-12-18T10:00:00.000Z'),
    completedAt: at('2026-12-18T10:30:00.000Z'),
  };

  it('starts the next match just after the previous one completed', () => {
    const second: RoomMatchPeriod = {
      matchId: 'm2',
      status: 'in_progress',
      startedAt: at('2026-12-18T10:31:00.000Z'),
      completedAt: null,
    };
    expect(matchHistoryWindow([second, first], 'm1')).toEqual({
      since: undefined,
      until: first.completedAt,
    });
    expect(matchHistoryWindow([first, second], 'm2')).toEqual({
      since: at('2026-12-18T10:30:00.001Z'),
      until: undefined,
    });
  });

  it('starts at its own start when the previous match never completed', () => {
    const stale: RoomMatchPeriod = {
      ...first,
      status: 'abandoned',
      completedAt: null,
    };
    const next: RoomMatchPeriod = {
      matchId: 'm2',
      status: 'completed',
      startedAt: at('2026-12-18T11:00:00.000Z'),
      completedAt: at('2026-12-18T11:30:00.000Z'),
    };
    expect(matchHistoryWindow([stale, next], 'm2')?.since).toEqual(
      next.startedAt,
    );
  });

  it('returns null for a match not in the room', () => {
    expect(matchHistoryWindow([first], 'other')).toBeNull();
  });

  it('narrows the window to the requested range', () => {
    expect(
      withinMatchWindow(
        { since: at('2026-12-18T10:10:00.000Z') },
        { since: at('2026-12-18T10:00:00.000Z'), until: first.completedAt! },
      ),
    ).toEqual({
      since: at('2026-12-18T10:10:00.000Z'),
      until: first.completedAt,
    });
  });
});
