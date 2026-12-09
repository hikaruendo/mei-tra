'use client';
import type { GameHistoryHandSnapshotContract } from '@contracts/game-history';
import { useTranslations } from 'next-intl';
import { CardFace } from '@/components/game/CardFace';
import styles from './GameHistoryHands.module.scss';

export function GameHistoryHands({
  snapshots,
}: {
  snapshots: GameHistoryHandSnapshotContract[];
}) {
  const t = useTranslations('gameHistoryDock');
  return (
    <section className={styles.snapshots} aria-label={t('allStartingHands')}>
      {snapshots.map((snapshot) => (
        <section key={snapshot.eventId} className={styles.snapshot}>
          <h5>
            {t(snapshot.redealt ? 'allRedealtHands' : 'allStartingHands')}
          </h5>
          <div className={styles.players}>
            {snapshot.hands.map((player, index) => (
              <div key={player.seatId} className={styles.player}>
                <div className={styles.playerHeading}>
                  <strong>
                    {player.playerName
                      ? `${index + 1}. ${player.playerName}`
                      : t('playerNumber', { number: index + 1 })}
                  </strong>
                  <span>
                    {t('handCardCount', { count: player.cards.length })}
                  </span>
                </div>
                <div className={styles.cards}>
                  {player.cards.map((card, i) => (
                    <CardFace
                      card={card}
                      key={`${card}-${i}`}
                      className={styles.card}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
