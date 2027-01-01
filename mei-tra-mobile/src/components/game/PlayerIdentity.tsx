import { useState, type PropsWithChildren } from 'react';
import type { PlayerTitleLabel } from '@meitra/contracts/titles';
import { StyleSheet, View } from 'react-native';

import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { WornTitle } from '@/components/titles/WornTitle';
import { Text } from '@/components/ui/Text';
import { comPersonalityLabel } from '@/lib/com-personality';
import { getTeamDisplayName } from '@/lib/team-labels';
import { themedStyles, useTheme } from '@/theme/themed';
import type { MobilePlayer } from '@/types/game';

interface PlayerIdentityProps extends PropsWithChildren {
  player: MobilePlayer;
  avatarSize: number;
}

/** 自席・相手席で画像とプレイヤー情報の配置を揃える。 */
export function PlayerIdentity({ player, avatarSize, children }: PlayerIdentityProps) {
  const { teamColors } = useTheme();
  const styles = useStyles();
  const [wornTitle, setWornTitle] = useState<PlayerTitleLabel | null>(null);
  const personality = comPersonalityLabel(player);
  return (
    <View style={styles.container} testID={`player-identity-${player.seatId}`}>
      <View style={styles.row} testID={`player-info-row-${player.seatId}`}>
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
      {personality ? (
        <Text numberOfLines={1} style={styles.personality} testID={`com-personality-${player.seatId}`}>
          {personality.name}
        </Text>
      ) : null}
      {wornTitle && !player.isCOM ? <WornTitle fontSize={9} title={wornTitle} /> : null}
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  container: { width: '100%', gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 2, width: '100%' },
  details: { flex: 1, minWidth: 0, gap: 2 },
  name: { alignSelf: 'stretch', minWidth: 0, color: colors.text, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  personality: { alignSelf: 'stretch', color: colors.textMuted, fontSize: 9, fontWeight: '700', textAlign: 'center' },
  teamMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 2 },
  teamBadge: { flexShrink: 0, minWidth: 18, alignItems: 'center', maxWidth: '100%', paddingHorizontal: 1, paddingVertical: 1, borderRadius: 4, backgroundColor: colors.panelStrong, borderWidth: 1 },
  teamBadgeText: { fontSize: 9, fontWeight: '700' },
}));
