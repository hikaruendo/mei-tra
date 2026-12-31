import {
  isPlayerTitleKey,
  PLAYER_TITLES,
  type PlayerTitlesDto,
} from '@contracts/titles';
import type {
  PlayerTitleState,
  PublicPlayerTitles,
} from '../types/player-title.types';

interface PlayerTitleStateRow {
  matches: number;
  human_matches: number;
  partner_wins: number;
  people: number;
  worn: string | null;
  earned: { title: string; earned_at: string; seen_at: string | null }[];
}

/** Drops a title that a newer release saved, so a rolled-back backend still answers. */
export function toPlayerTitleState(data: unknown): PlayerTitleState | null {
  if (!data) return null;
  const row = data as PlayerTitleStateRow;
  return {
    counts: {
      matches: Number(row.matches),
      humanMatches: Number(row.human_matches),
      partnerWins: Number(row.partner_wins),
      people: Number(row.people),
    },
    worn: isPlayerTitleKey(row.worn) ? row.worn : null,
    earned: row.earned.flatMap(({ title, seen_at }) =>
      isPlayerTitleKey(title) ? [{ key: title, seen: seen_at !== null }] : [],
    ),
  };
}

export function toPlayerTitlesDto(state: PlayerTitleState): PlayerTitlesDto {
  const earned = new Map(state.earned.map((title) => [title.key, title]));
  return {
    worn: state.worn,
    titles: PLAYER_TITLES.map(({ key, measure, target }) => {
      const title = earned.get(key);
      return {
        key,
        target,
        // A title stays when its count drops, as when a partner deletes their account.
        progress: title ? target : Math.min(state.counts[measure], target),
        earned: title !== undefined,
        isNew: title?.seen === false,
      };
    }),
  };
}

export function toPublicPlayerTitles(
  state: PlayerTitleState,
): PublicPlayerTitles {
  const earned = new Set(state.earned.map(({ key }) => key));
  return {
    worn: state.worn,
    earned: PLAYER_TITLES.flatMap(({ key }) => (earned.has(key) ? [key] : [])),
  };
}
