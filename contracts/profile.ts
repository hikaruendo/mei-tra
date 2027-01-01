import type { GameMode } from './room';
import type { LeaderboardSelf } from './leaderboard';
import type { PlayerTitleLabel } from './titles';

export type PublicPlayerRecord = Pick<LeaderboardSelf, 'gamesPlayed' | 'gamesWon' | 'winRate'> & {
  gamesLost: number;
};

export interface PublicPlayerProfileDto {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  records: Record<GameMode, PublicPlayerRecord>;
  /** 本人が選んで付けている称号。称号を止めているサーバーと、古いサーバーは付けない。 */
  wornTitle?: PlayerTitleLabel | null;
  /** 取った称号。並びは titles 表の順。画面では使わない。配布済みの古いモバイルアプリが読む。 */
  titles?: PlayerTitleLabel[];
}

export type FontSizePreset = 'standard' | 'large' | 'xlarge' | 'xxlarge';

export type HandSortDirection = 'strong-right' | 'strong-left';

export type CardDesign = 'standard' | 'densho';

export type TransportTheme = 'light' | 'dark';

export interface TransportUserPreferences {
  /** 登録済みアカウントの部屋作成時の初期値。未設定は17点。 */
  defaultPointsToWin?: number;
  /** Omitted profiles default to enabled; not an affirmative consent record. */
  gameLogLearningEnabled?: boolean;
  notifications: boolean;
  sound: boolean;
  theme: TransportTheme;
  fontSize: FontSizePreset;
  /** Optional: profiles created before the setting existed omit it. */
  startPlayerAnimation?: boolean;
  /** Omitted by older profiles; clients render the standard design. */
  cardDesign?: CardDesign;
  /** Rank order within each suit; omitted profiles keep stronger ranks on the right. */
  handSortDirection?: HandSortDirection;
}

export interface UserProfileDto {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  createdAt: string;
  updatedAt: string;
  lastSeenAt: string;
  gamesPlayed: number;
  gamesWon: number;
  totalScore: number;
  preferences: TransportUserPreferences;
}

export interface UpdateUserProfileRequestDto {
  username?: string;
  displayName?: string;
  avatarUrl?: string;
  preferences?: Partial<TransportUserPreferences>;
}

export interface AvatarUploadResponseDto {
  message: string;
  avatarUrl: string;
  profile: UserProfileDto;
}
