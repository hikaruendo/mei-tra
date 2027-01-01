import { Text } from '@/components/ui/Text';
import type { TeamNames } from '@meitra/contracts/game';
import type {
  GameHistoryReplayEventContract,
  GameHistoryReplayViewContract,
  GameHistorySummaryContract,
} from '@meitra/contracts/game-history';
import { Fragment, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import {
  buildProEventRows,
  buildRoundTableRows,
  replayRoundLabel,
  type BidAuctionRow,
  type ProEventRow,
  type RoundRow,
} from '@/lib/game-log-rows';
import { listReplayRounds } from '@meitra/game-client/replay-rounds';
import { themedStyles, useTheme } from '@/theme/themed';
import type { MobilePlayer } from '@/types/game';
import { GameHistoryHands } from './GameHistoryHands';
import { MiniCard } from '@/components/game/MiniCard';
import { SuitMarks } from '@/components/game/SuitMarks';
import { getLocaleTag, t } from '@/i18n';

interface GameHistoryProps {
  replay: GameHistoryReplayViewContract | null;
  summary: GameHistorySummaryContract | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  players?: MobilePlayer[];
  teamNames?: TeamNames;
  showMembershipEvents?: boolean;
}

/**
 * Column weights, tuned so the "ラウンド" heading fits on one line down to 320pt
 * (it needs ~44pt at 11px). It was 0.8, which left ~34pt and wrapped it to two
 * lines. The cell itself only ever holds a one or two digit number, so the
 * heading is what sets this column's width.
 */
const COL = {
  round: 1.3,
  blower: 1.8,
  bid: 2.3,
  score: 2.0,
} as const;

function BidHistory({
  auctions,
  id,
  label,
}: {
  auctions: BidAuctionRow[];
  id: string;
  label: string;
}) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label} ${t('gameLog.bidHistory')}`}
        onPress={() => setOpen((current) => !current)}
        style={styles.bidToggle}
        testID={`game-history-bids-${id}`}
      >
        <View style={[styles.triangle, open && styles.triangleOpen]} />
        <Text style={styles.bidToggleText}>{t('gameLog.bidHistory')}</Text>
      </Pressable>
      {open
        ? auctions.map((auction) => (
            <View key={auction.id} style={styles.bidAuction}>
              {auction.redealt ? (
                <Text style={styles.bidRedealt}>{t('gameLog.bidRedealt')}</Text>
              ) : null}
              {auction.actions.map((action) => (
                <View key={action.id} style={styles.bidRow}>
                  <View
                    style={[
                      styles.bidPlayer,
                      action.role && styles.bidPlayerWithRole,
                    ]}
                  >
                    <Text numberOfLines={1} style={styles.bidPlayerName}>
                      {action.player}
                    </Text>
                    {action.role ? (
                      <Text style={styles.bidRole}>
                        {t(
                          action.role === 'first'
                            ? 'gameLog.firstBidder'
                            : 'gameLog.lastBidder',
                        )}
                      </Text>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.bidValue,
                      action.passed && styles.bidPassed,
                      action.won && styles.bidWon,
                    ]}
                  >
                    <SuitMarks>{action.bid}</SuitMarks>
                  </Text>
                </View>
              ))}
            </View>
          ))
        : null}
    </View>
  );
}

function Row({ row, index }: { row: RoundRow; index: number }) {
  const { teamColors } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.rowGroup, index % 2 === 1 && styles.rowAlt]}>
      <View style={styles.row}>
        <Text style={[styles.cell, styles.roundCell, { flex: COL.round }]}>
          {row.roundNumber}
        </Text>
        <Text numberOfLines={1} style={[styles.cell, { flex: COL.blower }]}>
          {row.blower}
        </Text>
        <Text numberOfLines={2} style={[styles.cell, { flex: COL.bid }]}>
          <SuitMarks>{row.bid}</SuitMarks>
        </Text>
        <View style={[styles.scoreCell, { flex: COL.score }]}>
          {row.inProgress ? (
            <Text style={styles.inProgress}>{t('gameLog.inProgress')}</Text>
          ) : (
            row.scores.map((score) => (
              <Text key={score.team} style={styles.scoreLine}>
                <Text style={{ color: teamColors[score.team] }}>
                  {score.label}
                </Text>
                <Text style={styles.scoreValue}> {score.delta}</Text>
              </Text>
            ))
          )}
        </View>
      </View>
      {row.auctions.length > 0 ? (
        <BidHistory
          auctions={row.auctions}
          id={row.key}
          label={replayRoundLabel(row.roundNumber, row.matchNumber)}
        />
      ) : null}
    </View>
  );
}

function getEventPlayerName(event: GameHistoryReplayEventContract): string {
  const playerDetail = event.detailItems.find(
    (detail) => detail.labelKey === 'player' && detail.value.kind === 'player',
  );
  if (playerDetail?.value.kind === 'player' && playerDetail.value.playerName) {
    return playerDetail.value.playerName;
  }

  const playerNames = event.actionData.playerNames;
  if (
    event.actorSeatId &&
    typeof playerNames === 'object' &&
    playerNames !== null &&
    !Array.isArray(playerNames)
  ) {
    const playerName = (playerNames as Record<string, unknown>)[
      event.actorSeatId
    ];
    if (typeof playerName === 'string' && playerName.length > 0) {
      return playerName;
    }
  }

  return t('common.player');
}

function ProEventLogRow({ row }: { row: ProEventRow }) {
  const styles = useStyles();
  return (
    <View style={styles.eventCard}>
      <Text style={styles.eventTime}>
        {new Date(row.timestamp).toLocaleTimeString(getLocaleTag())}
      </Text>
      <Text style={styles.eventText}>
        <SuitMarks>{row.text}</SuitMarks>
      </Text>
    </View>
  );
}

// A reconnect is a socket coming back to a seat it already holds, so it is
// named apart from a join.
const MEMBERSHIP_ACTION_LABEL_KEYS: Partial<
  Record<GameHistoryReplayEventContract['actionType'], string>
> = {
  player_joined: 'gameLog.joined',
  player_reconnected: 'gameLog.reconnected',
  player_left: 'gameLog.left',
};

function MembershipRow({ event }: { event: GameHistoryReplayEventContract }) {
  const styles = useStyles();
  const playerName = getEventPlayerName(event);
  const actionLabel = t(MEMBERSHIP_ACTION_LABEL_KEYS[event.actionType] ?? 'gameLog.left');

  return (
    <View style={styles.membershipRow}>
      <Text style={styles.membershipTime}>
        {new Date(event.timestamp).toLocaleTimeString(getLocaleTag())}
      </Text>
      <Text style={styles.membershipText}>
        {t('gameLog.membershipEntry', {
          name: playerName,
          action: actionLabel,
        })}
      </Text>
    </View>
  );
}

export function GameHistory({
  replay,
  summary,
  loading,
  error,
  onRefresh,
  players,
  teamNames,
  showMembershipEvents = true,
}: GameHistoryProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  const rows = useMemo(
    () => buildRoundTableRows(replay, players ?? [], teamNames),
    [replay, players, teamNames],
  );
  const proEventRows = useMemo(
    () => buildProEventRows(replay, players ?? [], teamNames),
    [replay, players, teamNames],
  );
  const membershipEvents = useMemo(
    () =>
      showMembershipEvents
        ? (replay?.rounds ?? [])
            .flatMap((round) => round.events)
            .filter(
              (event) => event.actionType in MEMBERSHIP_ACTION_LABEL_KEYS,
            )
            .sort(
              (left, right) =>
                Date.parse(left.timestamp) - Date.parse(right.timestamp),
            )
        : [],
    [replay, showMembershipEvents],
  );
  const oldestFirstRounds = useMemo(
    () => listReplayRounds(replay?.rounds ?? []).reverse(),
    [replay],
  );
  const startingHands = useMemo(
    () =>
      oldestFirstRounds.filter(
        ({ round }) => !round.handSnapshots?.length && (round.viewerStartingHand?.length ?? 0) > 0,
      ),
    [oldestFirstRounds],
  );

  const completedHandRounds = useMemo(
    () => oldestFirstRounds.filter(
      ({ round }) => (round.handSnapshots?.length ?? 0) > 0,
    ),
    [oldestFirstRounds],
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.gold} size="small" />
        <Text style={styles.loadingText}>{t('gameLog.loading')}</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{error}</Text>
        <Pressable onPress={onRefresh}>
          <Text style={styles.retryText}>{t('gameLog.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable hitSlop={8} onPress={onRefresh}>
          <Text style={styles.refresh}>{t('gameLog.refresh')}</Text>
        </Pressable>
      </View>

      {rows.length === 0 &&
      membershipEvents.length === 0 &&
      proEventRows.length === 0 && completedHandRounds.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.emptyText}>{t('gameLog.empty')}</Text>
        </View>
      ) : (
        <>
          <ScrollView
            contentContainerStyle={styles.sections}
            showsVerticalScrollIndicator={false}
          >
            {membershipEvents.length > 0 ? (
              <View
                style={styles.section}
                testID="game-history-membership-section"
              >
                <Text style={styles.sectionTitle}>{t('gameLog.membership')}</Text>
                {membershipEvents.map((event) => (
                  <MembershipRow event={event} key={event.id} />
                ))}
              </View>
            ) : null}
            {rows.length > 0 ? (
              <View>
                <View style={[styles.row, styles.headRow]}>
                  <Text numberOfLines={1} style={[styles.headCell, { flex: COL.round }]}>
                    {t('gameLog.round')}
                  </Text>
                  <Text numberOfLines={1} style={[styles.headCell, { flex: COL.blower }]}>
                    {t('gameLog.blower')}
                  </Text>
                  <Text numberOfLines={1} style={[styles.headCell, { flex: COL.bid }]}>
                    {t('gameLog.declaration')}
                  </Text>
                  <Text numberOfLines={1} style={[styles.headCell, { flex: COL.score }]}>
                    {t('gameLog.score')}
                  </Text>
                </View>
                {rows.map((row, index) => (
                  <Fragment key={row.key}>
                    {row.matchNumber !== null &&
                    row.matchNumber !== rows[index - 1]?.matchNumber ? (
                      <Text style={styles.matchHeading}>
                        {t('gameLog.matchN', { n: row.matchNumber })}
                      </Text>
                    ) : null}
                    <Row index={index} row={row} />
                  </Fragment>
                ))}
              </View>
            ) : null}
            {proEventRows.length > 0 ? (
              <View
                style={styles.section}
                testID="game-history-pro-events-section"
              >
                <Text style={styles.sectionTitle}>
                  {t('gameLog.proEvents')}
                </Text>
                {proEventRows.map((row) => (
                  <ProEventLogRow key={row.id} row={row} />
                ))}
              </View>
            ) : null}
            {completedHandRounds.length > 0 && (
              <GameHistoryHands rounds={completedHandRounds} />
            )}
            {startingHands.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>{t('gameLog.startingHands')}</Text>
                {startingHands.map(({ round, key, matchNumber }) => (
                  <View
                    key={`starting-hand-${key}`}
                    style={styles.handRow}
                  >
                    <Text style={styles.handLabel}>
                      {replayRoundLabel(round.roundNumber, matchNumber)}
                    </Text>
                    <View style={styles.handCards}>
                      {round.viewerStartingHand?.map((card, index) => (
                        <MiniCard
                          card={card}
                          key={`${key}-${card}-${index}`}
                        />
                      ))}
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
          </ScrollView>
        </>
      )}
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  container: {
    flex: 1,
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  refresh: {
    color: colors.goldText,
    fontSize: 13,
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  matchHeading: {
    color: colors.goldText,
    fontSize: 13,
    fontWeight: '700',
    paddingTop: 14,
    paddingBottom: 6,
  },
  rowGroup: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowAlt: {
    backgroundColor: colors.panelStrong,
  },
  bidToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  bidToggleText: {
    color: colors.goldText,
    fontSize: 13,
    fontWeight: '700',
  },
  triangle: {
    width: 0,
    height: 0,
    borderTopWidth: 5,
    borderBottomWidth: 5,
    borderLeftWidth: 8,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: colors.goldText,
  },
  triangleOpen: {
    transform: [{ rotate: '90deg' }],
  },
  bidAuction: {
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  bidRedealt: {
    color: colors.textMuted,
    fontSize: 12,
    paddingBottom: 4,
  },
  bidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 12,
    rowGap: 4,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  bidPlayer: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: 8,
  },
  // Keeps the name readable: a long bid moves to the next line instead.
  bidPlayerWithRole: {
    flexBasis: 150,
    flexGrow: 1,
  },
  bidPlayerName: {
    color: colors.text,
    flexShrink: 1,
    fontSize: 13,
  },
  bidRole: {
    color: colors.textMuted,
    borderColor: colors.border,
    borderRadius: 4,
    borderWidth: 1,
    flexShrink: 0,
    fontSize: 11,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  bidValue: {
    color: colors.text,
    flexShrink: 0,
    marginLeft: 'auto',
    fontSize: 13,
    fontWeight: '700',
  },
  bidPassed: {
    color: colors.textMuted,
    fontWeight: '400',
  },
  bidWon: {
    color: colors.goldText,
  },
  headRow: {
    borderBottomWidth: 1,
    borderBottomColor: colors.gold,
    paddingVertical: 8,
    backgroundColor: 'transparent',
  },
  headCell: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  cell: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 18,
  },
  roundCell: {
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
    textAlign: 'center',
  },
  scoreCell: {
    gap: 2,
  },
  scoreLine: {
    fontSize: 12,
    fontWeight: '700',
  },
  scoreValue: {
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  sections: {
    gap: 18,
    paddingBottom: 8,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    color: colors.goldText,
    fontSize: 15,
    fontWeight: '800',
  },
  membershipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  membershipTime: {
    color: colors.textMuted,
    fontSize: 11,
    minWidth: 72,
  },
  membershipText: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  eventCard: {
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.panelStrong,
  },
  eventTime: {
    color: colors.textMuted,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  eventText: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
  inProgress: {
    color: colors.textMuted,
    fontSize: 12,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 32,
  },
  loadingText: {
    color: colors.textMuted,
    fontSize: 13,
  },
  errorText: {
    color: colors.dangerText,
    fontSize: 13,
    textAlign: 'center',
  },
  retryText: {
    color: colors.goldText,
    fontSize: 13,
    fontWeight: '700',
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 13,
  },
  handRow: {
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.panelStrong,
  },
  handLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  handCards: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
}));
