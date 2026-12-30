'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { RoundSettlement, TeamNames } from '@contracts/game';
import { getChomboClaim, chomboConfirmationKey, createChomboAnnouncement, type ChomboPresentation } from '@meitra/game-client/chombo-confirmation';
import { getTeamDisplayName } from '@/lib/utils/teamLabels';
import styles from './index.module.scss';

interface Props {
  scope: string;
  phase: string | null;
  settlement?: RoundSettlement | null;
  teamNames?: TeamNames;
  players: readonly { seatId: string; name: string }[];
  canConfirm: boolean;
  onConfirm: () => void;
  onCue: (correct: boolean) => void;
}

export function ChomboConfirmation({ scope, phase, settlement, teamNames, players, canConfirm, onConfirm, onCue }: Props) {
  const t = useTranslations('game');
  const tChombo = useTranslations('chomboReport');
  const claim = getChomboClaim(settlement, players);
  const claimDetails = claim ? t('roundResult.claimDetails', {
    reporter: claim.reporter ?? t('roundResult.unknownPlayer'),
    target: claim.target ?? t('roundResult.unknownPlayer'),
    violation: tChombo(claim.violationLabelKey),
  }) : null;
  const key = chomboConfirmationKey(scope, phase, settlement);
  const [announcement] = useState(createChomboAnnouncement);
  const [presentation, setPresentation] = useState<ChomboPresentation>({ key: null, phase: 'idle' });
  const dialog = useRef<HTMLDialogElement>(null);
  const visible = key !== null && presentation.key === key && presentation.phase !== 'idle';
  const revealing = presentation.phase === 'claim';

  const correct = settlement?.kind === 'chombo-correct';
  useEffect(
    () => announcement.present(key, () => onCue(correct), setPresentation),
    [announcement, key, onCue, correct],
  );
  useEffect(() => {
    if (!visible) return;
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [visible]);

  if (!visible || !settlement) return null;
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-label={t(revealing ? 'roundResult.claimTitle' : 'roundResult.confirmationTitle')}
      onCancel={(event) => event.preventDefault()}
      data-testid="chombo-confirmation"
    >
      <div aria-live="polite" aria-atomic="true">
        {revealing ? (
          <div className={styles.claim} data-testid="chombo-claim">
            <span className={styles.overline} aria-hidden="true">CHOMBO</span>
            <span className={styles.seal} aria-hidden="true">!</span>
            <h2 className={styles.claimTitle}>{t('roundResult.claimTitle')}</h2>
            {claim ? <p className={styles.claimDetails} data-testid="chombo-claim-violation">{tChombo(claim.violationLabelKey)}</p> : null}
          </div>
        ) : (
          <div className={styles.ruling}>
            {claimDetails ? <p className={styles.rulingClaim} data-testid="chombo-claim-details">{claimDetails}</p> : null}
            <p className={`${styles.verdict} ${correct ? styles.verdictCorrect : styles.verdictIncorrect}`} data-testid="chombo-verdict">
              <span className={styles.verdictMark} aria-hidden="true">{correct ? '✓' : '✕'}</span>
              <span>{t(correct ? 'roundResult.chombo-correct' : 'roundResult.chombo-incorrect')}</span>
            </p>
            <div className={styles.outcome}>
              {settlement.pointsAwarded > 0 ? (
                <p data-testid="round-score-line">{t('roundResult.pendingScoreLine', {
                  team: getTeamDisplayName(settlement.awardedTeam, teamNames, (team) => t(team === 0 ? 'roundResult.teamRed' : 'roundResult.teamBlack')),
                  gain: settlement.pointsAwarded,
                })}</p>
              ) : null}
              <p data-testid="pending-score-notice">{t('roundResult.confirmationNotice')}</p>
            </div>
          </div>
        )}
      </div>
      {!revealing && (canConfirm ? (
        <button className={styles.confirm} onClick={onConfirm}>{t('confirmChombo')}</button>
      ) : (
        <p className={styles.waiting}>{t('waitingForRoundHost')}</p>
      ))}
    </dialog>
  );
}
