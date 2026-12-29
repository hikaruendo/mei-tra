import type { BgmTrack } from './bgm-track';

// The mobile app's files are the originals. The bundler copies them into the build under hashed,
// immutable names, so browsers download each one once and the repository keeps a single copy.
export const BGM_SOURCES: Record<BgmTrack, string> = {
  home: new URL('../../mei-tra-mobile/assets/sounds/bgm/home.m4a', import.meta.url).href,
  lobby: new URL('../../mei-tra-mobile/assets/sounds/bgm/lobby.m4a', import.meta.url).href,
  tutorial: new URL('../../mei-tra-mobile/assets/sounds/bgm/tutorial.m4a', import.meta.url).href,
  match: new URL('../../mei-tra-mobile/assets/sounds/bgm/match.m4a', import.meta.url).href,
  'match-reach': new URL('../../mei-tra-mobile/assets/sounds/bgm/match-reach.m4a', import.meta.url).href,
  settlement: new URL('../../mei-tra-mobile/assets/sounds/bgm/settlement.m4a', import.meta.url).href,
};
