import { Text } from '@/components/ui/Text';
import type { DealAnimationCue } from '@meitra/game-client/deal-animation';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PlayingCard } from '@/components/game/PlayingCard';
import { MiniCard } from '@/components/game/MiniCard';
import { NegriCard } from '@/components/game/NegriCard';
import { DealtCard } from '@/components/game/DealtCard';
import { BidMark } from '@/components/game/BidMark';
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
  /** Made the highest bid so far. What was bid is at the top of the board. */
  hasWinningBid?: boolean;
  /** Passed in this round's blow, shown on the seat so the history sheet is not needed. */
  hasPassed?: boolean;
  isDisconnected?: boolean;
  isIdle?: boolean;
  negriCard?: string;
  agariCard?: string;
  revealedHand?: string[];
  onPress?: () => void;
  dealAnimationCue?: DealAnimationCue | null;
  reducedMotion?: boolean | null;
}

export function PlayerSeat({
  player,
  avatarSize,
  isTurn,
  isSelf = false,
  hasWinningBid = false,
  hasPassed = false,
  isDisconnected = false,
  isIdle = false,
  negriCard,
  agariCard,
  revealedHand,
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

  const showsPass = hasPassed && !hasWinningBid;
  const marks = hasWinningBid || showsPass || isDisconnected || isIdle || negriCard || agariCard ? (
    <>
      {hasWinningBid ? <BidMark testID={`player-seat-bid-${player.seatId}`} /> : null}
      {showsPass ? (
        <View style={styles.passBadge} testID={`player-seat-pass-${player.seatId}`}>
          <Text style={styles.passBadgeText}>{t('seat.passed')}</Text>
        </View>
      ) : null}
      {negriCard ? (
        <View style={styles.specialCard}>
          <NegriCard canReveal={false} card={negriCard} />
          <Text style={styles.specialCardLabel}>{t('seat.negri')}</Text>
        </View>
      ) : null}
      {agariCard ? (
        <View style={styles.specialCard}>
          <PlayingCard card={agariCard} size="seat" width={SEAT_CARD_WIDTH} />
          <Text style={styles.specialCardLabel}>{t('seat.agariShort')}</Text>
        </View>
      ) : null}
      {isDisconnected || isIdle ? (
        <Text style={styles.statusBadge}>{t(isDisconnected ? 'seat.disconnected' : 'seat.idle')}</Text>
      ) : null}
    </>
  ) : null;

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
      style={styles.container}
    >
      <PlayerIdentity
        player={player}
        avatarSize={avatarSize}
        isTurn={isTurn}
        isUnresponsive={isDisconnected || isIdle}
        marks={marks}
      >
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
  container: {
    width: '100%',
    minWidth: 0,
    maxWidth: PLAYER_SEAT_WIDTH,
    flexGrow: 0,
    flexShrink: 1,
    alignItems: 'center',
    gap: 2,
  },
  statusBadge: {
    color: colors.warning,
    fontSize: 11,
    fontWeight: '700',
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
  specialCard: {
    alignItems: 'center',
  },
  specialCardLabel: {
    color: colors.textMuted,
    fontSize: 9,
    lineHeight: 12,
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
