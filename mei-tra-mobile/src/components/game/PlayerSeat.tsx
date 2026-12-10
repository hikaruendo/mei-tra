import { Text } from '@/components/ui/Text';
import type { TeamNames } from '@meitra/contracts/game';
import type { DealAnimationCue } from '@meitra/game-client/deal-animation';
import { Pressable, StyleSheet, View } from 'react-native';

import { PlayingCard } from '@/components/game/PlayingCard';
import { MiniCard } from '@/components/game/MiniCard';
import { NegriCard } from '@/components/game/NegriCard';
import { DealtCard } from '@/components/game/DealtCard';
import { TurnClock } from '@/components/game/TurnClock';
import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { getTeamDisplayName } from '@/lib/team-labels';
import { cardStackMargin } from '@/theme/cards';
import { colors, teamColors } from '@/theme/colors';
import type { MobilePlayer } from '@/types/game';
import { t } from '@/i18n';

const SEAT_CARD_ROW_SIZE = 5;
const SEAT_CARD_WIDTH = 18;
const HIDDEN_CARD_WIDTH = 14;
const HIDDEN_CARD_COUNT = 3;

interface PlayerSeatProps {
  player: MobilePlayer;
  avatarSize: number;
  isTurn: boolean;
  isSelf?: boolean;
  declaration?: string;
  isBlowWinner?: boolean;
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
  const statusLabel = isDisconnected
    ? t('seat.disconnected')
    : isIdle
      ? t('seat.idle')
      : isTurn
        ? t('seat.currentTurn')
        : t('seat.waitingTurn');

  const faceDownCount = Math.min(player.hand.length, HIDDEN_CARD_COUNT);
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
        name: player.name,
        self: isSelf ? t('seat.a11ySelf') : '',
        status: statusLabel,
        count: player.hand.length,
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
            {t('seat.agari', { card: declaration })}
          </Text>
        </View>
      ) : null}
      {isTurn ? (
        <View style={styles.turnBadgeSlot}>
          <TurnClock size={22} />
        </View>
      ) : null}
      <View style={styles.identityRow}>
        <PlayerAvatar player={player} size={avatarSize} />
        <View style={styles.identityText}>
          <Text numberOfLines={1} style={styles.name}>
            {player.name}{isSelf ? t('blow.youSuffix') : ''}
          </Text>
          <View style={styles.teamMeta}>
            <View style={[styles.teamBadge, { borderColor: teamColors[player.team] }]}>
              <Text numberOfLines={1} style={[styles.teamBadgeText, { color: teamColors[player.team] }]}>
                {getTeamDisplayName(player.team, teamNames)}
              </Text>
            </View>
            {teamFieldCounts ? (
              <Text numberOfLines={1} style={styles.fieldCountText}>
                {t('seat.fieldsWonShort', { count: teamFieldCounts[player.team] ?? 0 })}
              </Text>
            ) : null}
          </View>
          {!revealedRows && faceDownCount > 0 ? (
            <View style={styles.cardRow}>
              {Array.from({ length: faceDownCount }).map((_, i) => (
                <View key={i} style={i > 0 ? styles.cardOverlap : undefined}>
                  <DealtCard
                    cue={dealAnimationCue}
                    index={i}
                    reducedMotion={reducedMotion}
                    seatId={player.seatId}
                  >
                    <PlayingCard faceDown size="seat" width={HIDDEN_CARD_WIDTH} />
                  </DealtCard>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </View>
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

const styles = StyleSheet.create({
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
    maxWidth: 110,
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
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    width: '100%',
  },
  identityText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  teamMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  name: {
    maxWidth: 96,
    color: colors.text,
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },
  teamBadge: {
    flexShrink: 0,
    maxWidth: '100%',
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: colors.panelStrong,
    borderWidth: 1,
  },
  teamBadgeText: {
    fontSize: 9,
    fontWeight: '700',
  },
  // A disconnected or idle seat keeps its text at full strength; the border
  // and the status label below the name say what is wrong.
  unresponsive: {
    borderColor: colors.warning,
    borderWidth: 2,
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
    color: colors.gold,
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
  fieldCountText: {
    color: colors.textMuted,
    fontSize: 8,
  },
  cardRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 2,
  },
  cardOverlap: {
    marginLeft: cardStackMargin(HIDDEN_CARD_WIDTH),
  },
});
