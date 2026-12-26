export type BgmTrack = 'home' | 'lobby' | 'tutorial' | 'match' | 'match-reach' | 'settlement';

interface TableState {
  playing: boolean;
  /** The round is over and its scores are up, until the host moves on. */
  settling: boolean;
  /** A team is within one point of victory. */
  reach: boolean;
  showingResult: boolean;
}

/** The track for the open screen. Null leaves the result jingle on its own. */
export function bgmTrackFor(
  pathname: string,
  { playing, settling, reach, showingResult }: TableState,
): BgmTrack | null {
  if (pathname === '/tutorial') return 'tutorial';
  if (pathname === '/rooms') return 'lobby';
  if (!pathname.startsWith('/room/')) return 'home';
  if (showingResult) return null;
  if (!playing) return 'lobby';
  // The scores change before the next round begins, so reach waits for the settlement to end.
  if (settling) return 'settlement';
  return reach ? 'match-reach' : 'match';
}
