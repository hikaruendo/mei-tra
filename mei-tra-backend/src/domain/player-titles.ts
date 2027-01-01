import type { PlayerTitleKey } from '@contracts/titles';
import type { PlayerTitleState } from '../types/player-title.types';

/** Titles whose condition the player has met but that are not saved yet. */
export function titlesToAward({
  counts,
  titles,
}: PlayerTitleState): PlayerTitleKey[] {
  return titles
    .filter(
      ({ earned, measure, target }) => !earned && counts[measure] >= target,
    )
    .map(({ key }) => key);
}

/** The switch to stop titles in production: PLAYER_TITLES_ENABLED=false. */
export function playerTitlesEnabled(): boolean {
  return process.env.PLAYER_TITLES_ENABLED !== 'false';
}
