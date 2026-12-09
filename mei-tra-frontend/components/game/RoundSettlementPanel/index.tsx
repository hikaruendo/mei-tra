import type { RoundSettlement } from '@contracts/game';
import { useTranslations } from 'next-intl';
import type { TeamNames } from '@/types/game.types';
import { getTeamDisplayName } from '@/lib/utils/teamLabels';
import styles from './index.module.scss';

interface Props {
  settlement: RoundSettlement;
  teamNames?: TeamNames;
}

export function RoundSettlementPanel({ settlement, teamNames }: Props) {
  const t = useTranslations('game.roundResult');
  const teamLabel = (team: 0 | 1) =>
    getTeamDisplayName(team, teamNames, (value) =>
      t(value === 0 ? 'teamRed' : 'teamBlack'),
    );
  const isChombo = settlement.kind === 'chombo-correct' || settlement.kind === 'chombo-incorrect';
  const isPlayResult = settlement.kind === 'play' || settlement.kind === 'open';

  return (
    <section className={styles.panel} aria-label={settlement.scorePending ? t('confirmationTitle') : t('title', { round: settlement.roundNumber })}>
      <h2 className={styles.title}>{settlement.scorePending ? t('confirmationTitle') : t('title', { round: settlement.roundNumber })}</h2>
      {isChombo ? <p className={styles.verdict} data-testid="chombo-verdict">{t(settlement.kind)}</p> : null}
      {settlement.pointsAwarded > 0 ? (
        <p className={styles.scoreLine} data-testid="round-score-line">
          {t(settlement.scorePending ? 'pendingScoreLine' : 'scoreLine', {
            team: teamLabel(settlement.awardedTeam),
            gain: settlement.pointsAwarded,
          })}
        </p>
      ) : null}
      {settlement.scorePending ? <p data-testid="pending-score-notice">{t('confirmationNotice')}</p> : null}
      {isPlayResult ? (
        <div className={styles.breakdown}>
          <p>{t('declaration', { declared: settlement.declaredPairs, won: settlement.wonFields })}</p>
          {settlement.kind === 'open' && settlement.awardedUnplayedFields > 0 ? (
            <p>{t('openFields', {
              played: settlement.playedFieldsWon,
              remaining: settlement.awardedUnplayedFields,
              total: settlement.wonFields,
            })}</p>
          ) : null}
          <p className={styles.formula}>
            {settlement.calculatedPoints >= 0
              ? t('successFormula', {
                  declared: settlement.declaredPairs,
                  won: settlement.wonFields,
                  points: settlement.calculatedPoints,
                })
              : t('failedFormula', {
                  declared: settlement.declaredPairs,
                  won: settlement.wonFields,
                  points: settlement.calculatedPoints,
                })}
          </p>
        </div>
      ) : !isChombo ? (
        <p className={styles.formula}>{t(settlement.kind)}</p>
      ) : null}
    </section>
  );
}
