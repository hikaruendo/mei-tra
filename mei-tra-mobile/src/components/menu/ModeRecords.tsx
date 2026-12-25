import type { PublicPlayerProfileDto } from '@meitra/contracts/profile';
import { GAME_MODES } from '@meitra/contracts/room';
import { LEADERBOARD_MODE_LABEL_KEYS } from '@meitra/game-client/leaderboard-standing';

import { ValueRow } from './ValueRow';
import { SettingsCard } from '@/components/settings/SettingsScaffold';
import { t } from '@/i18n';

/** Records of matches between four people, one section per game mode. */
export function ModeRecords({ records }: { records: PublicPlayerProfileDto['records'] }) {
  return GAME_MODES.map((mode) => {
    const record = records[mode];
    const rows = [
      ['matches', record.gamesPlayed],
      ['wins', record.gamesWon],
      ['losses', record.gamesLost],
      ['winRate', record.gamesPlayed ? `${record.winRate.toFixed(1)}%` : '—'],
    ] as const;
    return (
      <SettingsCard key={mode} title={t(`leaderboard.${LEADERBOARD_MODE_LABEL_KEYS[mode]}`)}>
        {rows.map(([key, value]) => (
          <ValueRow key={key} label={t(`publicProfile.${key}`)} value={value} />
        ))}
      </SettingsCard>
    );
  });
}
