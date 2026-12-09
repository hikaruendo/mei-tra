'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { RoundSettlement, TeamNames } from '@contracts/game';
import { chomboConfirmationKey, createChomboAnnouncement, type ChomboPresentation } from '@meitra/game-client/chombo-confirmation';
import { RoundSettlementPanel } from '@/components/game/RoundSettlementPanel';
import styles from './index.module.scss';

interface Props {
  scope: string;
  phase: string | null;
  settlement?: RoundSettlement | null;
  teamNames?: TeamNames;
  canConfirm: boolean;
  onConfirm: () => void;
  onCue: () => void;
}

export function ChomboConfirmation({ scope, phase, settlement, teamNames, canConfirm, onConfirm, onCue }: Props) {
  const t = useTranslations('game');
  const key = chomboConfirmationKey(scope, phase, settlement);
  const [announcement] = useState(createChomboAnnouncement);
  const [presentation, setPresentation] = useState<ChomboPresentation>({ key: null, phase: 'idle' });
  const dialog = useRef<HTMLDialogElement>(null);
  const visible = key !== null && presentation.key === key && presentation.phase !== 'idle';
  const revealing = presentation.phase === 'claim';

  useEffect(() => announcement.present(key, onCue, setPresentation), [announcement, key, onCue]);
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
            <p className={styles.claimHint}>{t('roundResult.claimHint')}</p>
          </div>
        ) : (
          <div className={styles.ruling}><RoundSettlementPanel settlement={settlement} teamNames={teamNames} /></div>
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
