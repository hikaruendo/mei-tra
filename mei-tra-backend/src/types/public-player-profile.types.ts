import type { UserProfile } from './user.types';
import type { GameMode } from './room.types';
import type { PublicPlayerTitles } from './player-title.types';
import type { WinRateLeaderboardSelf } from './leaderboard.types';

export interface PublicPlayerProfile {
  profile: Pick<UserProfile, 'id' | 'displayName' | 'avatarUrl'>;
  records: Record<GameMode, WinRateLeaderboardSelf | null>;
  /** Null while titles are switched off or cannot be read. */
  titles: PublicPlayerTitles | null;
}
