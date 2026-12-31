import type { PlayerTitleKey, PlayerTitleMeasure } from '@contracts/titles';

export interface EarnedPlayerTitle {
  key: PlayerTitleKey;
  seen: boolean;
}

/** What the database counted for one registered player. */
export interface PlayerTitleState {
  counts: Record<PlayerTitleMeasure, number>;
  worn: PlayerTitleKey | null;
  earned: EarnedPlayerTitle[];
}

export interface PublicPlayerTitles {
  worn: PlayerTitleKey | null;
  earned: PlayerTitleKey[];
}
