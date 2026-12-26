import type { TransportTeamScores } from '@meitra/contracts/game';

/** One point from victory, shown as リーチ on the score board. */
export function isTeamAtReach(scores: TransportTeamScores, pointsToWin: number, team: 0 | 1): boolean {
  return (scores[team]?.total ?? 0) === Math.max(pointsToWin, 1) - 1;
}
