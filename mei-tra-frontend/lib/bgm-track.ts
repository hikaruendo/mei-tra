import type { TeamScores } from '@/types/game.types';

export type BgmTrack = 'home' | 'lobby' | 'tutorial' | 'match' | 'match-reach' | 'settlement';

export interface BgmTable {
  playing: boolean;
  /** The round is over and its scores are up. */
  settling: boolean;
  /** A team is within one point of victory in this round. */
  reach: boolean;
  showingResult: boolean;
}

export const NO_TABLE: BgmTable = { playing: false, settling: false, reach: false, showingResult: false };

/** Scores move in half points. The mobile app has the same rule in src/lib/reach.ts. */
export function isAnyTeamAtReach(scores: TeamScores, pointsToWin: number): boolean {
  return ([0, 1] as const).some((team) => {
    const left = Math.max(pointsToWin, 1) - (scores[team]?.total ?? 0);
    return left > 0 && left <= 1;
  });
}

/** Picks the same music as the mobile app for the matching screen. */
export function bgmTrackFor(
  pathname: string,
  session: 'loading' | 'signed-in' | 'signed-out',
  table: BgmTable,
): BgmTrack | null {
  const path = pathname.replace(/^\/(?:ja|en)(?=\/|$)/, '') || '/';
  // This page has no header, so music there could not be turned off.
  if (path === '/auth/reset-password') return null;
  if (path === '/tutorial') return 'tutorial';
  if (path === '/rooms') return 'lobby';
  if (path !== '/') return 'home';
  // One address holds the landing page, the room list, the waiting room and the table.
  if (session === 'loading') return null;
  if (session === 'signed-out') return 'home';
  // The victory and defeat sounds have this screen to themselves.
  if (table.showingResult) return null;
  if (!table.playing) return 'lobby';
  if (table.settling) return 'settlement';
  return table.reach ? 'match-reach' : 'match';
}
