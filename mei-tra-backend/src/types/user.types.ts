import type {
  HandSortDirection,
  CardDesign,
  FontSizePreset,
} from '@contracts/profile';

export interface UserProfile {
  id: string; // Supabase auth user ID
  username: string;
  displayName: string;
  avatarUrl?: string;
  createdAt: Date;
  updatedAt: Date;
  lastSeenAt: Date;
  accountDeletionStartedAt?: Date;

  // Game statistics
  gamesPlayed: number;
  gamesWon: number;
  totalScore: number;

  // User preferences
  preferences: UserPreferences;
}

export interface UserPreferences {
  defaultPointsToWin?: number;
  /** Omitted profiles default to enabled; not an affirmative consent record. */
  gameLogLearningEnabled?: boolean;
  notifications: boolean;
  sound: boolean;
  theme: 'light' | 'dark';
  fontSize: FontSizePreset;
  /** Optional: profiles created before these settings existed omit them. */
  startPlayerAnimation?: boolean;
  cardDesign?: CardDesign;
  handSortDirection?: HandSortDirection;
}

export interface CreateUserProfileDto {
  username: string;
  displayName: string;
  avatarUrl?: string;
  preferences?: Partial<UserPreferences>;
}

export interface UpdateUserProfileDto {
  username?: string;
  displayName?: string;
  avatarUrl?: string;
  preferences?: Partial<UserPreferences>;
}

export interface AuthenticatedUser {
  id: string; // Supabase auth user ID
  email?: string;
  /** Supabase anonymous (guest) session; upgrading keeps the same id. */
  isAnonymous: boolean;
  profile: UserProfile;
}

// Lightweight DTO for chat features
export interface ChatProfileDto {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  rankTier?: string;
  countryCode?: string;
}

// Database row type for user_profiles table
export interface UserProfileRow {
  id: string;
  username: string;
  display_name: string;
  avatar_url?: string;
  created_at: string;
  updated_at: string;
  last_seen_at: string;
  account_deletion_started_at?: string | null;
  games_played: number;
  games_won: number;
  total_score: number;
  preferences: UserPreferences;
}
