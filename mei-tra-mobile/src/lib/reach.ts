import type { TransportTeamScores } from '@meitra/contracts/game';

/** What a team within one point of victory still needs, or null. Scores move in half points. */
export function pointsLeftAtReach(scores: TransportTeamScores, pointsToWin: number, team: 0 | 1): number | null {
  const left = Math.max(pointsToWin, 1) - (scores[team]?.total ?? 0);
  return left > 0 && left <= 1 ? left : null;
}
