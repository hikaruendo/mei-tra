import { useState, type PropsWithChildren, type ReactNode } from 'react';
import type { PlayerTitleLabel } from '@meitra/contracts/titles';
import { StyleSheet, View } from 'react-native';

import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { TurnClock } from '@/components/game/TurnClock';
import { TitleBadge } from '@/components/titles/WornTitle';
import { Text } from '@/components/ui/Text';
import { comPersonalityLabel } from '@/lib/com-personality';
import { getTeamDisplayName } from '@/lib/team-labels';
import { themedStyles, useTheme } from '@/theme/themed';
import type { MobilePlayer } from '@/types/game';

/** 称号と手番の時計は、同じ場所に同じ大きさで出す。 */
const CORNER_SIZE = 22;

interface PlayerIdentityProps extends PropsWithChildren {
  player: MobilePlayer;
  avatarSize: number;
  isTurn?: boolean;
  /** 切断中・放置中。枠の線の色で示す。 */
  isUnresponsive?: boolean;
  /** 吹き、ネグリなど、席によって有無が変わるもの。枠の大きさを変えないよう枠の下に並べる。 */
  marks?: ReactNode;
}

/**
 * 自席・相手席で共通のプレイヤーの枠。全席が同じ高さになるよう、枠の中には全員にあるものだけを置き、
 * 称号と手番の時計は右上の角に重ね、ほかの印は枠の下に並べる。
 */
export function PlayerIdentity({
  player,
  avatarSize,
  isTurn = false,
  isUnresponsive = false,
  marks,
  children,
}: PlayerIdentityProps) {
  const { teamColors } = useTheme();
  const styles = useStyles();
  const [wornTitle, setWornTitle] = useState<PlayerTitleLabel | null>(null);
  const personality = comPersonalityLabel(player);
  return (
    <View style={styles.container} testID={`player-identity-${player.seatId}`}>
      <View
        style={[styles.frame, isTurn && styles.turn, isUnresponsive && styles.unresponsive]}
        testID={`player-frame-${player.seatId}`}
      >
        {wornTitle && !player.isCOM ? (
          <View style={styles.corner}><TitleBadge size={CORNER_SIZE} title={wornTitle} /></View>
        ) : null}
        {isTurn ? (
          <View pointerEvents="none" style={[styles.corner, styles.clock]}><TurnClock size={CORNER_SIZE} /></View>
        ) : null}
        <View style={[styles.row, { minHeight: avatarSize }]} testID={`player-info-row-${player.seatId}`}>
          <PlayerAvatar player={player} size={avatarSize} onWornTitle={setWornTitle} />
          <View style={styles.details}>
            <View style={styles.teamMeta}>
              {/* A seat has room for the colour only, not for a name the room gave the team. */}
              <View style={[styles.teamBadge, { borderColor: teamColors[player.team] }]}>
                <Text numberOfLines={1} style={[styles.teamBadgeText, { color: teamColors[player.team] }]}>
                  {getTeamDisplayName(player.team)}
                </Text>
              </View>
            </View>
            {children}
          </View>
        </View>
        <Text
          ellipsizeMode="tail"
          numberOfLines={1}
          style={styles.name}
          testID={`player-name-${player.seatId}`}
        >
          {player.name}
        </Text>
      </View>
      {personality || marks ? (
        <View style={styles.marks} testID={`player-marks-${player.seatId}`}>
          {personality ? (
            <Text numberOfLines={1} style={styles.personality} testID={`com-personality-${player.seatId}`}>
              {personality.name}
            </Text>
          ) : null}
          {marks}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  container: { width: '100%' },
  frame: {
    width: '100%',
    gap: 2,
    padding: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panel,
  },
  // 太くした線の分だけ内側の余白を減らし、枠の大きさを変えない。
  turn: { borderColor: colors.turnRing, borderWidth: 2, padding: 3 },
  unresponsive: { borderColor: colors.warning, borderWidth: 2, padding: 3 },
  // Overhangs the frame's top-right corner, matching web's .avatarTurnBadge.
  corner: { position: 'absolute', top: -6, right: -7, zIndex: 3 },
  // 手番の時計は、同じ場所の称号の上に重ねる。
  clock: { zIndex: 4 },
  marks: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'center', gap: 4, marginTop: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 2, width: '100%' },
  details: { flex: 1, minWidth: 0, gap: 2 },
  name: { alignSelf: 'stretch', minWidth: 0, color: colors.text, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  personality: { color: colors.textMuted, fontSize: 9, fontWeight: '700', textAlign: 'center' },
  teamMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 2 },
  teamBadge: { flexShrink: 0, minWidth: 18, alignItems: 'center', maxWidth: '100%', paddingHorizontal: 1, paddingVertical: 1, borderRadius: 4, backgroundColor: colors.panelStrong, borderWidth: 1 },
  teamBadgeText: { fontSize: 9, fontWeight: '700' },
}));
