import { bgmTrackFor } from '../bgm-track';

const idle = { playing: false, showingResult: false };
const playing = { playing: true, showingResult: false };

it.each([
  ['/home', idle, 'home'],
  ['/sign-in', idle, 'home'],
  ['/settings/preferences', idle, 'home'],
  ['/rooms', idle, 'lobby'],
  ['/tutorial', idle, 'tutorial'],
  ['/room/abc', idle, 'lobby'],
  ['/room/abc', playing, 'match'],
  ['/room/current', playing, 'match'],
  // A game that is still open must not follow the player to other screens.
  ['/home', playing, 'home'],
  ['/rooms', playing, 'lobby'],
  ['/room/abc', { playing: true, showingResult: true }, null],
  // A rematch puts the room back to waiting.
  ['/room/abc', { playing: false, showingResult: false }, 'lobby'],
] as const)('%s with %j plays %s', (pathname, table, track) => {
  expect(bgmTrackFor(pathname, table)).toBe(track);
});
