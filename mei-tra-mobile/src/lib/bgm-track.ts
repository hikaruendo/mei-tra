export type BgmTrack = 'home' | 'lobby' | 'tutorial' | 'match';

interface TableState {
  playing: boolean;
  showingResult: boolean;
}

/** The track for the open screen. Null leaves the result jingle on its own. */
export function bgmTrackFor(pathname: string, { playing, showingResult }: TableState): BgmTrack | null {
  if (pathname === '/tutorial') return 'tutorial';
  if (pathname === '/rooms') return 'lobby';
  if (!pathname.startsWith('/room/')) return 'home';
  if (showingResult) return null;
  return playing ? 'match' : 'lobby';
}
