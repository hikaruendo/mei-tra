import type { LeaderboardResponse } from '@meitra/contracts/leaderboard';
import type { GameMode } from '@meitra/contracts/room';

/** Translation keys under `leaderboard.` for each mode tab. */
export const LEADERBOARD_MODE_LABEL_KEYS = {
  normal: 'modeNormal',
  pro: 'modePro',
} as const satisfies Record<GameMode, string>;

/** What the viewer is told about their own standing: a key under `leaderboard.` and its values. */
export type LeaderboardStandingMessage =
  | { key: 'myRank'; values: { rank: number; wins: number; games: number } }
  | { key: 'unlisted'; values: { games: number } }
  | { key: 'noGames' | 'guestNote'; values: Record<string, never> };

export function describeLeaderboardStanding(
  leaderboard: LeaderboardResponse,
  isGuest: boolean,
): LeaderboardStandingMessage {
  if (isGuest) return { key: 'guestNote', values: {} };
  const games = leaderboard.me?.gamesPlayed ?? 0;
  if (leaderboard.me?.rank) {
    return {
      key: 'myRank',
      values: {
        rank: leaderboard.me.rank,
        wins: leaderboard.me.gamesWon,
        games,
      },
    };
  }
  return games === 0
    ? { key: 'noGames', values: {} }
    : { key: 'unlisted', values: { games } };
}
