import {
  isPlayerTitleKey,
  type PlayerTitleLabel,
  type PlayerTitleMeasure,
  type PlayerTitlesDto,
} from '@contracts/titles';
import type {
  PlayerTitleState,
  PublicPlayerTitles,
} from '../types/player-title.types';

/** titles.measure in the database, which also names the count it is compared with. */
const MEASURES = {
  matches: 'matches',
  human_matches: 'humanMatches',
  partner_wins: 'partnerWins',
  people: 'people',
} as const satisfies Record<string, PlayerTitleMeasure>;

type MeasureColumn = keyof typeof MEASURES;

interface PlayerTitleStateRow extends Record<MeasureColumn, number> {
  worn: string | null;
  titles: {
    key: string;
    name_ja: string;
    name_en: string;
    measure: MeasureColumn;
    target: number;
    earned_at: string | null;
    seen_at: string | null;
  }[];
}

/** Drops a title this release has no picture for, as after a rollback. */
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
    titles: row.titles.flatMap((title) =>
      isPlayerTitleKey(title.key)
        ? [
            {
              key: title.key,
              name: { ja: title.name_ja, en: title.name_en },
              measure: MEASURES[title.measure],
              target: title.target,
              earned: title.earned_at !== null,
              seen: title.seen_at !== null,
            },
          ]
        : [],
    ),
  };
}

export function toPlayerTitlesDto(state: PlayerTitleState): PlayerTitlesDto {
  return {
    worn: state.worn,
    titles: state.titles.map(
      ({ key, name, measure, target, earned, seen }) => ({
        key,
        name,
        measure,
        target,
        // A title stays when its count drops, as when a partner deletes their account.
        progress: earned ? target : Math.min(state.counts[measure], target),
        earned,
        isNew: earned && !seen,
      }),
    ),
  };
}

export function toPublicPlayerTitles({
  worn,
  titles,
}: PlayerTitleState): PublicPlayerTitles {
  const earned: PlayerTitleLabel[] = titles
    .filter((title) => title.earned)
    .map(({ key, name }) => ({ key, name }));
  return { worn: earned.find(({ key }) => key === worn) ?? null, earned };
}
