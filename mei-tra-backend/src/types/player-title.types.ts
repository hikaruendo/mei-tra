import type {
  PlayerTitleKey,
  PlayerTitleLabel,
  PlayerTitleMeasure,
} from '@contracts/titles';

/** One row of the titles table, with what this player has done about it. */
export interface PlayerTitle extends PlayerTitleLabel {
  measure: PlayerTitleMeasure;
  target: number;
  earned: boolean;
  /** The player's own screen has announced it. */
  seen: boolean;
}

/** What the database counted for one registered player. */
export interface PlayerTitleState {
  counts: Record<PlayerTitleMeasure, number>;
  worn: PlayerTitleKey | null;
  /** In display order: every title that can be earned now, and those already earned. */
  titles: PlayerTitle[];
}

export interface PublicPlayerTitles {
  worn: PlayerTitleLabel | null;
  earned: PlayerTitleLabel[];
}
