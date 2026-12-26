import { bgmTrackFor } from '../bgm-track';

const idle = { playing: false, settling: false, reach: false, showingResult: false };
const playing = { ...idle, playing: true };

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
  ['/room/abc', { ...playing, reach: true }, 'match-reach'],
  ['/room/abc', { ...playing, settling: true }, 'settlement'],
  // The new scores are up, but the round at reach has not begun.
  ['/room/abc', { ...playing, settling: true, reach: true }, 'settlement'],
  ['/home', { ...playing, settling: true, reach: true }, 'home'],
  ['/room/abc', { ...playing, showingResult: true }, null],
  ['/room/abc', { ...playing, settling: true, showingResult: true }, null],
  // A rematch puts the room back to waiting.
  ['/room/abc', { ...idle, reach: true }, 'lobby'],
] as const)('%s with %j plays %s', (pathname, table, track) => {
  expect(bgmTrackFor(pathname, table)).toBe(track);
});
