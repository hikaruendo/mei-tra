import type {
  PublicPlayerProfileDto,
  PublicPlayerRecord,
} from '@contracts/profile';
import type { PublicPlayerProfile } from '../types/public-player-profile.types';
import type { WinRateLeaderboardSelf } from '../types/leaderboard.types';

function toRecord(record: WinRateLeaderboardSelf | null): PublicPlayerRecord {
  const gamesPlayed = record?.gamesPlayed ?? 0;
  const gamesWon = record?.gamesWon ?? 0;
  return {
    gamesPlayed,
    gamesWon,
    gamesLost: gamesPlayed - gamesWon,
    winRate: record?.winRate ?? 0,
  };
}

export function toPublicPlayerProfileDto(
  value: PublicPlayerProfile,
): PublicPlayerProfileDto {
  return {
    id: value.profile.id,
    displayName: value.profile.displayName,
    avatarUrl: value.profile.avatarUrl ?? null,
    records: {
      normal: toRecord(value.records.normal),
      pro: toRecord(value.records.pro),
    },
    ...(value.titles && {
      wornTitle: value.titles.worn,
      titles: value.titles.earned,
    }),
  };
}
