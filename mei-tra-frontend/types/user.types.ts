import type { HandSortDirection, CardDesign, FontSizePreset as ContractFontSizePreset } from '@contracts/profile';

export type FontSizePreset = ContractFontSizePreset;

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  createdAt: Date;
  updatedAt: Date;
  lastSeenAt: Date;
  gamesPlayed: number;
  gamesWon: number;
  totalScore: number;
  preferences: UserPreferences;
}

export interface UserPreferences {
  defaultPointsToWin?: number;
  /** Omitted profiles default to enabled; not an affirmative consent record. */
  gameLogLearningEnabled?: boolean;
  notifications: boolean;
  sound: boolean;
  theme: 'system' | 'light' | 'dark';
  fontSize: FontSizePreset;
  cardDesign?: CardDesign;
  handSortDirection?: HandSortDirection;
  startPlayerAnimation: boolean;
}

export interface AuthUser {
  id: string;
  email?: string;
  // Supabase anonymous (guest) session; upgrading via updateUser keeps the same id.
  isAnonymous?: boolean;
  profile: UserProfile | null;
}

export interface SignUpData {
  email: string;
  password: string;
  // Optional: when omitted, the DB trigger auto-generates a unique @handle (user_xxxx).
  username?: string;
  displayName: string;
  locale?: 'ja' | 'en';
}

export interface SignInData {
  email: string;
  password: string;
}

export interface GuestSignInData {
  displayName: string;
  locale?: 'ja' | 'en';
}

export interface UpgradeAccountData {
  email: string;
  password: string;
}
