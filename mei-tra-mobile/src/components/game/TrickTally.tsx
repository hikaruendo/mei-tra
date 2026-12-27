import type { Team, TeamNames } from '@meitra/contracts/game';
import { StyleSheet, View } from 'react-native';

import { useTutorialAnchor } from '@/components/tutorial/TutorialAnchors';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { getTeamDisplayName } from '@/lib/team-labels';
import { themedStyles, useTheme } from '@/theme/themed';

const TEAMS: Team[] = [0, 1];

interface TrickTallyProps {
  counts: Record<number, number>;
  teamNames?: TeamNames;
}

/**
 * Tricks each team has won this round, shown once per team instead of on every seat.
 * Teams go by colour here even when the room has named them: two long names cut
 * short can look the same, and they push the tally onto a second line, which
 * shrinks the field. The score bar above pairs each name with its colour.
 */
export function TrickTally({ counts, teamNames }: TrickTallyProps) {
  const { teamColors } = useTheme();
  const styles = useStyles();
  const anchorRef = useTutorialAnchor('takenCount');

  return (
    <View collapsable={false} ref={anchorRef} style={styles.container} testID="trick-tally">
      {TEAMS.map((team) => {
        const count = counts[team] ?? 0;
        const units = t('board.trickUnit');
        const unit = count === 1 ? t('board.trickUnitOne') : units;
        return (
          <View
            accessibilityLabel={`${getTeamDisplayName(team, teamNames)} ${count} ${unit}`}
            accessible
            key={team}
            style={[styles.team, { borderColor: teamColors[team] }]}
            testID={`trick-tally-${team}`}
          >
            <Text numberOfLines={1} style={[styles.name, { color: teamColors[team] }]}>
              {getTeamDisplayName(team)}
            </Text>
            <Text style={styles.count} testID={`trick-tally-count-${team}`}>
              {count}
            </Text>
            {unit === units ? <Text style={styles.unit}>{unit}</Text> : (
              // Keeps the width of the plural, so the board does not move when
              // "trick" turns into "tricks" and the row wraps.
              <View>
                <Text aria-hidden style={[styles.unit, styles.unitWidth]} testID={`trick-tally-unit-width-${team}`}>
                  {units}
                </Text>
                <Text style={[styles.unit, styles.unitText]}>{unit}</Text>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  container: {
    // Takes the space left beside the trump, or a line of its own when large
    // text does not fit there.
    flexShrink: 1,
    maxWidth: '100%',
    marginLeft: 'auto',
    flexDirection: 'row',
    gap: 6,
  },
  team: {
    flexShrink: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderRadius: 8,
    backgroundColor: colors.panelStrong,
  },
  name: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '800',
  },
  count: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    lineHeight: 24,
  },
  unit: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
  },
  unitWidth: { opacity: 0 },
  unitText: { position: 'absolute', left: 0, top: 0 },
}));
