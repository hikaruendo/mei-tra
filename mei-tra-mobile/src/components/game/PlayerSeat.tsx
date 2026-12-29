import { Text } from '@/components/ui/Text';
import type { TeamNames } from '@meitra/contracts/game';
import type { DealAnimationCue } from '@meitra/game-client/deal-animation';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PlayingCard } from '@/components/game/PlayingCard';
import { MiniCard } from '@/components/game/MiniCard';
import { NegriCard } from '@/components/game/NegriCard';
import { DealtCard } from '@/components/game/DealtCard';
import { SuitMarks } from '@/components/game/SuitMarks';
import { TurnClock } from '@/components/game/TurnClock';
import { PlayerIdentity } from '@/components/game/PlayerIdentity';
import { cardStackMargin } from '@/theme/cards';
import { themedStyles } from '@/theme/themed';
import { PLAYER_SEAT_WIDTH } from '@/theme/players';
import type { MobilePlayer } from '@/types/game';
import { t } from '@/i18n';
import { comPersonalityLabel } from '@/lib/com-personality';

const SEAT_CARD_ROW_SIZE = 5;
const SEAT_CARD_WIDTH = 18;
const HIDDEN_CARD_WIDTH = 14;

interface PlayerSeatProps {
  player: MobilePlayer;
  avatarSize: number;
  isTurn: boolean;
  isSelf?: boolean;
  declaration?: string;
  isBlowWinner?: boolean;
  /** Passed in this round's blow, shown on the seat so the history sheet is not needed. */
  hasPassed?: boolean;
  isDisconnected?: boolean;
  isIdle?: boolean;
  negriCard?: string;
  agariCard?: string;
  revealedHand?: string[];
  teamNames?: TeamNames;
  teamFieldCounts?: Record<number, number>;
  onPress?: () => void;
  dealAnimationCue?: DealAnimationCue | null;
  reducedMotion?: boolean | null;
}

export function PlayerSeat({
  player,
  avatarSize,
  isTurn,
  isSelf = false,
  declaration,
  isBlowWinner = false,
  hasPassed = false,
  isDisconnected = false,
  isIdle = false,
  negriCard,
  agariCard,
  revealedHand,
  teamNames,
  teamFieldCounts,
  onPress,
  dealAnimationCue = null,
  reducedMotion = false,
}: PlayerSeatProps) {
  const styles = useStyles();
  const [hiddenHandWidth, setHiddenHandWidth] = useState(0);
  const statusLabel = isDisconnected
    ? t('seat.disconnected')
    : isIdle
      ? t('seat.idle')
      : isTurn
        ? t('seat.currentTurn')
        : t('seat.waitingTurn');

  const personality = comPersonalityLabel(player);
  const faceDownCount = player.handCount;
  const hiddenCardWidth = Math.min(HIDDEN_CARD_WIDTH, hiddenHandWidth || HIDDEN_CARD_WIDTH);
  // 小数座標の丸めで端がはみ出さないよう、1pxの余裕を残す。
  const hiddenCardStep = faceDownCount > 1
    ? Math.min(
      hiddenCardWidth + cardStackMargin(hiddenCardWidth),
      Math.max(0, (hiddenHandWidth - hiddenCardWidth - 1) / (faceDownCount - 1)),
    )
    : 0;
  const revealedRows = revealedHand
    ? Array.from(
        { length: Math.ceil(revealedHand.length / SEAT_CARD_ROW_SIZE) },
        (_, row) =>
          revealedHand.slice(
            row * SEAT_CARD_ROW_SIZE,
            (row + 1) * SEAT_CARD_ROW_SIZE,
          ),
      )
    : null;

  return (
    <Pressable
      accessibilityLabel={t('seat.a11yLabel', {
        name: personality
          ? `${player.name} (${personality.name}: ${personality.description})`
          : player.name,
        self: isSelf ? t('seat.a11ySelf') : '',
        status: statusLabel,
        count: player.handCount,
      })}
      accessibilityHint={onPress ? t('seat.switchPerspective') : undefined}
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      testID={`player-seat-${player.seatId}`}
      style={[
        styles.container,
        isTurn && styles.turn,
        (isDisconnected || isIdle) && styles.unresponsive,
      ]}
    >
      {isBlowWinner && declaration ? (
        <View style={styles.declarationBadge}>
          <Text style={styles.declarationBadgeText}>
            <SuitMarks>{t('seat.winningBid', { declaration })}</SuitMarks>
          </Text>
        </View>
      ) : hasPassed ? (
        <View style={styles.passBadge} testID={`player-seat-pass-${player.seatId}`}>
          <Text style={styles.passBadgeText}>{t('seat.passed')}</Text>
        </View>
      ) : null}
      {isTurn ? (
        <View style={styles.turnBadgeSlot}>
          <TurnClock size={22} />
        </View>
      ) : null}
      <PlayerIdentity player={player} avatarSize={avatarSize} teamNames={teamNames} teamFieldCounts={teamFieldCounts}>
        {!revealedRows && faceDownCount > 0 ? (
          <View
            style={[styles.cardRow, styles.hiddenHandRow]}
            testID={`hidden-hand-${player.seatId}`}
            onLayout={(event) => setHiddenHandWidth(event.nativeEvent.layout.width)}
          >
            {Array.from({ length: faceDownCount }).map((_, i) => (
              <View
                key={i}
                style={[styles.hiddenHandCard, { marginLeft: i > 0 ? hiddenCardStep - hiddenCardWidth : 0 }]}
                testID={`hidden-hand-card-${player.seatId}-${i}`}
              >
                <DealtCard
                  cue={dealAnimationCue}
                  index={i}
                  reducedMotion={reducedMotion}
                  seatId={player.seatId}
                >
                  <PlayingCard faceDown size="seat" width={hiddenCardWidth} />
                </DealtCard>
              </View>
            ))}
          </View>
        ) : null}
      </PlayerIdentity>
      {isDisconnected ? (
        <Text style={styles.statusBadge}>{t('seat.disconnected')}</Text>
      ) : isIdle ? (
        <Text style={styles.statusBadge}>{t('seat.idle')}</Text>
      ) : null}
      {negriCard || agariCard ? <View style={styles.specialCards}>
      {negriCard ? (
        <View style={styles.specialCardRow}>
          <NegriCard canReveal={false} card={negriCard} />
          <Text style={styles.specialCardLabel}>{t('seat.negri')}</Text>
        </View>
      ) : null}
      {agariCard ? (
        <View style={styles.specialCardRow}>
          <PlayingCard card={agariCard} size="seat" width={SEAT_CARD_WIDTH} />
          <Text style={styles.specialCardLabel}>{t('seat.agariShort')}</Text>
        </View>
      ) : null}
      </View> : null}
      {revealedRows ? (
        revealedRows.map((cards, row) => (
          <View key={row} style={styles.cardRow}>
            {cards.map((card) => (
              <MiniCard key={card} card={card} />
            ))}
          </View>
        ))
      ) : null}
    </Pressable>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  turnBadgeSlot: {
    // Overhangs the seat's top-right corner, matching web's .avatarTurnBadge
    // (top: -0.32rem; right: -0.4rem).
    position: 'absolute',
    top: -6,
    right: -7,
    zIndex: 4,
  },
  container: {
    width: '100%',
    minWidth: 0,
    maxWidth: PLAYER_SEAT_WIDTH,
    flexGrow: 0,
    flexShrink: 1,
    alignItems: 'center',
    gap: 2,
    padding: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panel,
  },
  turn: {
    borderColor: colors.turnRing,
    borderWidth: 2,
    // Gives back what the wider border takes, so the field below keeps its size.
    padding: 3,
  },
  // A disconnected or idle seat keeps its text at full strength; the border
  // and the status label below the name say what is wrong.
  unresponsive: {
    borderColor: colors.warning,
    borderWidth: 2,
    padding: 3,
  },
  statusBadge: {
    color: colors.warning,
    fontSize: 11,
    fontWeight: '700',
  },
  declarationBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.backgroundElevated,
  },
  declarationBadgeText: {
    color: colors.goldText,
    fontSize: 9,
    fontWeight: '800',
    textAlign: 'center',
  },
  passBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundElevated,
  },
  passBadgeText: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '800',
    textAlign: 'center',
  },
  specialCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  specialCards: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  specialCardLabel: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '700',
  },
  cardRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 2,
  },
  hiddenHandRow: {
    width: '100%',
  },
  hiddenHandCard: {
    flexShrink: 0,
  },
}));
