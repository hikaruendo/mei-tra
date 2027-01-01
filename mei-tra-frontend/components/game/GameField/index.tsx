import React from 'react';
import { useTranslations } from 'next-intl';
import { Player, Field } from '@/types/game.types';
import {
  getCardSeatPosition,
  getSeatOrderWithSelfBottom,
} from '@/lib/utils/tableOrder';
import { CardFace } from '@/components/game/CardFace';
import { withPendingFieldCard } from '@meitra/game-client/pending-hand-card';
import styles from './index.module.scss';

interface GameFieldProps {
  currentField: Field | null;
  /** This player's played card, drawn until the server answers. */
  pendingFieldCard?: string | null;
  players: Player[];
  onBaseSuitSelect: (suit: string) => void;
  isCurrentPlayer: boolean;
  currentSeatId: string;
}

export const GameField: React.FC<GameFieldProps> = ({
  currentField,
  pendingFieldCard = null,
  players,
  onBaseSuitSelect,
  isCurrentPlayer,
  currentSeatId,
}) => {
  const t = useTranslations('gameField');
  const isJokerBaseCard = currentField?.baseCard === 'JOKER';
  const needsBaseSuitSelection = isJokerBaseCard && !currentField?.baseSuit && isCurrentPlayer;
  const isRedBaseSuit = currentField?.baseSuit === '♥' || currentField?.baseSuit === '♦';

  const orderedPlayers = getSeatOrderWithSelfBottom(players, currentSeatId);
  const shownField = withPendingFieldCard(
    currentField,
    pendingFieldCard,
    currentSeatId || null,
  );
  const playedCards = shownField.cards;

  return (
    <div className={styles.fieldContainer} data-game-area="field">
      <div className={styles.fieldContainerOuter}>
        {/* The cushion is set on the table for the whole hand, so it stays put
            between tricks — the cards land on it rather than it appearing with
            them. Decorative, so it is hidden from assistive tech. */}
        <div className={styles.fieldMat} aria-hidden="true" data-field-mat />

        <div className={styles.fieldContainerInner}>
          {playedCards.map((card: string, index: number) => {
            const playedBySeatId = shownField.playedBySeatIds[index] ?? '';
            const position = getCardSeatPosition(playedBySeatId, orderedPlayers);

            return (
              <div
                key={index}
                className={`${styles.playedCard} ${styles[position]}`}
                style={{ zIndex: index + 1 }}
              >
                <div className={styles.card}>
                  <CardFace card={card} />
                </div>
              </div>
            );
          })}
        </div>

        {needsBaseSuitSelection ? (
          <div className={styles.baseSuitSelection} data-game-area="base-suit">
            <h3>{t('selectBaseSuit')}</h3>
            <div className={styles.suitButtons}>
              <button className={styles.blackSuit} onClick={() => onBaseSuitSelect('♠')}>♠</button>
              <button className={styles.redSuit} onClick={() => onBaseSuitSelect('♥')}>♥</button>
              <button className={styles.redSuit} onClick={() => onBaseSuitSelect('♦')}>♦</button>
              <button className={styles.blackSuit} onClick={() => onBaseSuitSelect('♣')}>♣</button>
            </div>
          </div>
        ) : currentField?.baseSuit && (
          <div className={styles.baseSuitBadge} aria-label={`${t('suit')}: ${currentField.baseSuit}`}>
            <span className={styles.baseSuitBadgeLabel}>{t('suit')}</span>
            <span className={`${styles.baseSuitBadgeSymbol} ${isRedBaseSuit ? styles.redSuit : styles.blackSuit}`}>
              {currentField.baseSuit}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
