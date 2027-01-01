import { useTranslations } from 'next-intl';
import type { Team, TeamNames } from '@/types/game.types';
import { getTeamDisplayName } from '@/lib/utils/teamLabels';
import styles from './index.module.scss';

const TEAMS: Team[] = [0, 1];

interface TrickTallyProps {
  counts: Record<Team, number>;
  teamNames?: TeamNames;
}

/** Tricks each team has won this round, shown once per team instead of on every seat. */
export function TrickTally({ counts, teamNames }: TrickTallyProps) {
  const t = useTranslations('trickTally');
  const tGameInfo = useTranslations('gameInfo');
  const colorName = (team: Team) => tGameInfo(team === 0 ? 'teamRed' : 'teamBlack');

  return (
    <div className={styles.tally} data-game-area="taken-count">
      {TEAMS.map((team) => (
        <div
          key={team}
          className={`${styles.team} ${team === 0 ? styles.red : styles.black}`}
          role="img"
          aria-label={`${getTeamDisplayName(team, teamNames, colorName)} ${counts[team]} ${t('unit', { count: counts[team] })}`}
        >
          <span className={styles.name}>{colorName(team)}</span>
          <span className={styles.count}>{counts[team]}</span>
          <span className={styles.unit}>{t('unit', { count: counts[team] })}</span>
        </div>
      ))}
    </div>
  );
}
