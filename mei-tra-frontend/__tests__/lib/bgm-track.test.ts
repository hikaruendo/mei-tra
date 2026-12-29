import { bgmTrackFor, isAnyTeamAtReach, NO_TABLE } from '@/lib/bgm-track';

const playing = { ...NO_TABLE, playing: true };
const score = (total: number) => ({ deal: 0, blow: 0, play: 0, total });

describe('bgmTrackFor', () => {
  it.each([
    ['/ja', 'signed-out', NO_TABLE, 'home'],
    ['/ja', 'loading', NO_TABLE, null],
    ['/ja', 'signed-in', NO_TABLE, 'lobby'],
    ['/', 'signed-in', NO_TABLE, 'lobby'],
    ['/en', 'signed-in', playing, 'match'],
    ['/en', 'signed-in', { ...playing, reach: true }, 'match-reach'],
    ['/en', 'signed-in', { ...playing, reach: true, settling: true }, 'settlement'],
    ['/en', 'signed-in', { ...playing, settling: true, showingResult: true }, null],
    ['/ja/rooms', 'signed-in', NO_TABLE, 'lobby'],
    ['/en/tutorial', 'signed-out', NO_TABLE, 'tutorial'],
    ['/ja/leaderboard', 'signed-in', NO_TABLE, 'home'],
    ['/ja/auth/reset-password', 'signed-in', NO_TABLE, null],
  ] as const)('%s, %s: %o -> %s', (path, session, table, track) => {
    expect(bgmTrackFor(path, session, table)).toBe(track);
  });
});

it.each([
  [5, 3.5, false],
  [5, 4, true],
  [5, 4.5, true],
  [5, 5, false],
])('to %d points, a team with %d is at reach: %s', (pointsToWin, total, reach) => {
  expect(isAnyTeamAtReach({ 0: score(-2), 1: score(total) }, pointsToWin)).toBe(reach);
});
