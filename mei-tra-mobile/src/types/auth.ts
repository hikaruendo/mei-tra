import type { HandSortDirection, CardDesign, FontSizePreset, UserProfileDto } from '@meitra/contracts/profile';

export interface MobileUserProfile extends Pick<UserProfileDto, 'gamesPlayed' | 'gamesWon' | 'totalScore'> {
  displayName: string;
  defaultPointsToWin?: number;
  username: string;
  avatarUrl?: string;
  /** Defaults to true for profiles saved before sound effects existed. */
  sound: boolean;
  /** Defaults to true for profiles saved before the setting existed. */
  startPlayerAnimation: boolean;
  fontSize?: FontSizePreset;
  cardDesign?: CardDesign;
  handSortDirection?: HandSortDirection;
  gameLogLearningEnabled?: boolean;
}

export interface MobileAuthUser {
  id: string;
  email?: string;
  /** Supabase anonymous (guest) session; upgrading via updateUser keeps the same id. */
  isAnonymous?: boolean;
  profile: MobileUserProfile | null;
}
