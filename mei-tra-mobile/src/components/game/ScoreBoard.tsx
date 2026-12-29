import { Text } from '@/components/ui/Text';
import type {
  TeamNames,
  TransportTeamScores,
} from '@meitra/contracts/game';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTutorialAnchor } from '@/components/tutorial/TutorialAnchors';
import { useScreenTapDismiss } from '@/components/ui/ScreenTapBoundary';
import { t } from '@/i18n';
import { pointsLeftAtReach } from '@/lib/reach';
import { getTeamDisplayName } from '@/lib/team-labels';
import { themedStyles, useTheme } from '@/theme/themed';

const TEAMS = [0, 1] as const;

interface ScoreBoardProps {
  scores: TransportTeamScores;
  pointsToWin: number;
  teamNames?: TeamNames;
}

export function ScoreBoard({
  scores,
  pointsToWin,
  teamNames,
}: ScoreBoardProps) {
  const { teamColors } = useTheme();
  const styles = useStyles();
  const anchorRef = useTutorialAnchor('score');
  const target = Math.max(pointsToWin, 1);
  const [showsNames, setShowsNames] = useState(false);
  const hideNames = useCallback(() => setShowsNames(false), []);
  useScreenTapDismiss(showsNames ? hideNames : null);
  // "Red" and "Black" always fit, so there is nothing more to show for them.
  const hasOwnNames = TEAMS.some((team) => teamNames?.[team]?.trim());
  const renderTeam = (team: 0 | 1) => {
    const name = getTeamDisplayName(team, teamNames);
    const score = scores[team]?.total ?? 0;
    const pointsLeft = pointsLeftAtReach(scores, pointsToWin, team);
    const teamColor = teamColors[team];

    return (
      <View
        key={team}
        style={styles.team}
        testID={`scoreboard-team-${team}`}
      >
        <View style={styles.identity}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no"
            style={[styles.teamDot, { backgroundColor: teamColor }]}
          />
          <Text numberOfLines={1} style={styles.teamName}>
            {name}
          </Text>
        </View>
        <View style={styles.scoreLine}>
          <Text
            style={[styles.score, pointsLeft !== null && styles.reachScore]}
            testID={`scoreboard-score-${team}`}
          >
            {score}
          </Text>
          {pointsLeft !== null ? (
            <Text
              numberOfLines={1}
              style={styles.reachStatus}
              testID={`scoreboard-status-${team}`}
            >
              {t('scoreboard.pointsLeft', { points: pointsLeft })}
            </Text>
          ) : null}
        </View>
      </View>
    );
  };

  const label = t('scoreboard.accessibilityLabel', {
    team0: getTeamDisplayName(0, teamNames),
    score0: scores[0]?.total ?? 0,
    team1: getTeamDisplayName(1, teamNames),
    score1: scores[1]?.total ?? 0,
    target,
  });
  const content = (
    <>
      {renderTeam(0)}
      <View style={styles.target} testID="scoreboard-target">
        <Text style={styles.targetText} testID="scoreboard-target-text">
          {t('scoreboard.firstTo', { points: target })}
        </Text>
      </View>
      {renderTeam(1)}
    </>
  );

  return (
    <View collapsable={false} ref={anchorRef} style={styles.wrapper}>
      {hasOwnNames ? (
        <Pressable
          accessibilityHint={t('scoreboard.showNames')}
          accessibilityLabel={label}
          accessibilityRole="button"
          hitSlop={{ top: 8, bottom: 6 }}
          onPress={() => setShowsNames((shown) => !shown)}
          style={styles.container}
          testID="scoreboard"
        >
          {content}
        </Pressable>
      ) : (
        <View accessibilityLabel={label} accessible style={styles.container} testID="scoreboard">
          {content}
        </View>
      )}
      {hasOwnNames && showsNames ? (
        <View
          // The score bar already reads the full names out.
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={styles.names}
          testID="scoreboard-names"
        >
          {TEAMS.map((team) => (
            <View key={team} style={styles.nameRow}>
              <Text style={[styles.nameColor, { borderColor: teamColors[team], color: teamColors[team] }]}>
                {getTeamDisplayName(team)}
              </Text>
              <Text style={styles.fullName} testID={`scoreboard-full-name-${team}`}>
                {getTeamDisplayName(team, teamNames)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  wrapper: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
  },
  names: {
    // Lies over the board, so opening it does not move the field.
    position: 'absolute',
    top: '100%',
    left: 6,
    maxWidth: '100%',
    marginTop: 4,
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.backgroundElevated,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  nameColor: {
    flexShrink: 0,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  fullName: {
    flexShrink: 1,
    minWidth: 0,
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  container: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  team: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 5,
  },
  identity: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  teamDot: {
    width: 7,
    height: 7,
    flexShrink: 0,
    borderRadius: 4,
  },
  teamName: {
    flexShrink: 1,
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 14,
  },
  score: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    lineHeight: 24,
  },
  reachScore: {
    color: colors.goldText,
  },
  scoreLine: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  reachStatus: {
    color: colors.goldText,
    fontSize: 9,
    fontWeight: '700',
    lineHeight: 11,
  },
  target: {
    flexShrink: 0,
    marginHorizontal: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.panelStrong,
  },
  targetText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
  },
}));
