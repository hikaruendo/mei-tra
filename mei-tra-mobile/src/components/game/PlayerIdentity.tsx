import type { TeamNames } from '@meitra/contracts/game';
import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';

import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { comPersonalityLabel } from '@/lib/com-personality';
import { getTeamDisplayName } from '@/lib/team-labels';
import { themedStyles, useTheme } from '@/theme/themed';
import type { MobilePlayer } from '@/types/game';

interface PlayerIdentityProps extends PropsWithChildren {
  player: MobilePlayer;
  avatarSize: number;
  teamNames?: TeamNames;
  teamFieldCounts?: Record<number, number>;
}

/** 自席・相手席で画像とプレイヤー情報の配置を揃える。 */
export function PlayerIdentity({ player, avatarSize, teamNames, teamFieldCounts, children }: PlayerIdentityProps) {
  const { teamColors } = useTheme();
  const styles = useStyles();
  const personality = comPersonalityLabel(player);
  return (
    <View style={styles.container} testID={`player-identity-${player.seatId}`}>
      <View style={styles.row} testID={`player-info-row-${player.seatId}`}>
        <PlayerAvatar player={player} size={avatarSize} />
        <View style={styles.details}>
          <View style={styles.teamMeta}>
            <View style={[styles.teamBadge, { borderColor: teamColors[player.team] }]}>
              <Text numberOfLines={1} style={[styles.teamBadgeText, { color: teamColors[player.team] }]}>
                {getTeamDisplayName(player.team, teamNames)}
              </Text>
            </View>
            {teamFieldCounts ? (
              <Text numberOfLines={1} style={styles.fieldCount}>
                {t('seat.fieldsWonShort', { count: teamFieldCounts[player.team] ?? 0 })}
              </Text>
            ) : null}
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
  teamBadge: { flexShrink: 0, maxWidth: '100%', paddingHorizontal: 3, paddingVertical: 1, borderRadius: 4, backgroundColor: colors.panelStrong, borderWidth: 1 },
  teamBadgeText: { fontSize: 9, fontWeight: '700' },
  fieldCount: { color: colors.textMuted, fontSize: 8 },
}));
