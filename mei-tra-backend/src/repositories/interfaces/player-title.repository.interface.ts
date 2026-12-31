import type { PlayerTitleKey } from '@contracts/titles';
import type { PlayerTitleState } from '../../types/player-title.types';

export interface IPlayerTitleRepository {
  /** Null for a guest or an account that is gone. */
  getState(userId: string): Promise<PlayerTitleState | null>;
  /** Keeps the first record when the player already has a title. */
  add(userId: string, titles: PlayerTitleKey[]): Promise<void>;
  markSeen(userId: string, titles: PlayerTitleKey[]): Promise<void>;
  /** False when the player does not have the title. */
  wear(userId: string, title: PlayerTitleKey | null): Promise<boolean>;
}
