'use client';

import { Fragment, useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { listReplayRounds } from '@meitra/game-client/replay-rounds';
import { buildRoundBidHistory } from '@meitra/game-client/round-bid-history';
import { useGameHistory } from '@/hooks/useGameHistory';
import { Link } from '@/i18n/routing';
import { GameHistoryHands } from '@/components/game/GameHistoryHands';
import { CardFace } from '@/components/game/CardFace';
import { SuitMarks } from '@/components/game/SuitMarks';
import type {
  GameHistoryReplayActionType,
  GameHistoryReplayDetailItem,
  GameHistoryReplayEvent,
  GameHistoryReplayRound,
  GameHistorySummary,
} from '@/types/game-history.types';
import type { Player, Team, TeamNames } from '@/types/game.types';
import { getTeamDisplayName } from '@/lib/utils/teamLabels';
import styles from './GameHistoryDock.module.scss';

interface GameHistoryDockProps {
  roomId: string;
  /** 指定すると対局ログはこの対局だけを出す。無ければ部屋で行われた全対局を1つにまとめて出す。 */
  matchId?: string;
  gameStarted: boolean;
  players?: Player[];
  teamNames?: TeamNames;
  variant?: 'dock' | 'page';
  showOverview?: boolean;
  summaryOverride?: GameHistorySummary | null;
  includeSummaryFetch?: boolean;
  defaultOpen?: boolean;
  onClose?: () => void;
  hideOpenPage?: boolean;
}

const ACTION_TYPE_MESSAGE_KEYS = {
  game_started: 'actionTypes.game_started',
  blow_declared: 'actionTypes.blow_declared',
  blow_passed: 'actionTypes.blow_passed',
  play_phase_started: 'actionTypes.play_phase_started',
  card_played: 'actionTypes.card_played',
  field_recovered: 'actionTypes.field_recovered',
  field_completed: 'actionTypes.field_completed',
  chombo_reported: 'actionTypes.chombo_reported',
  open_failed: 'actionTypes.open_failed',
  round_completed: 'actionTypes.round_completed',
  round_cancelled: 'actionTypes.round_cancelled',
  round_reset: 'actionTypes.round_reset',
  broken_hand_revealed: 'actionTypes.broken_hand_revealed',
  game_over: 'actionTypes.game_over',
  player_stats_updated: 'actionTypes.player_stats_updated',
  player_joined: 'actionTypes.player_joined',
  player_reconnected: 'actionTypes.player_reconnected',
  player_left: 'actionTypes.player_left',
} as const;

// The history stores the violation as the rule name the server uses, which the
// report panel already names for players.
const CHOMBO_VIOLATION_MESSAGE_KEYS: Record<string, string> = {
  'negri-forget': 'negriForget',
  'wrong-suit': 'wrongSuit',
  'four-jack': 'fourJack',
  'last-tanzen': 'lastTanzen',
};

const extractScoreTotals = (
  value: Record<string, unknown> | null,
): Record<string, number> => {
  if (!value) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value)
      .map(([teamKey, teamValue]) => {
        if (
          !teamValue ||
          typeof teamValue !== 'object' ||
          typeof (teamValue as { total?: unknown }).total !== 'number'
        ) {
          return null;
        }

        return [teamKey, (teamValue as { total: number }).total] as const;
      })
      .filter((entry): entry is readonly [string, number] => Boolean(entry)),
  );
};

function getTextDetail(
  event: GameHistoryReplayEvent | undefined,
  labelKey: string,
): string | null {
  const detail = event?.detailItems.find((item) => item.labelKey === labelKey);

  return detail?.value.kind === 'text' ? detail.value.text : null;
}

function getPlayerDetailSeatId(
  event: GameHistoryReplayEvent | undefined,
  labelKey: string,
): string | null {
  const detail = event?.detailItems.find((item) => item.labelKey === labelKey);

  return detail?.value.kind === 'player' ? detail.value.seatId : null;
}

function getPlayerNameFromActionData(
  event: GameHistoryReplayEvent | undefined,
  seatId: string | null,
): string | null {
  if (!event || !seatId) {
    return null;
  }

  const playerNames = event.actionData.playerNames;
  if (
    typeof playerNames !== 'object' ||
    playerNames === null ||
    Array.isArray(playerNames)
  ) {
    return null;
  }

  const playerName = (playerNames as Record<string, unknown>)[seatId];
  return typeof playerName === 'string' && playerName.length > 0
    ? playerName
    : null;
}

function getPlayerDetailName(
  event: GameHistoryReplayEvent | undefined,
  labelKey: string,
): string | null {
  const detail = event?.detailItems.find((item) => item.labelKey === labelKey);

  return detail?.value.kind === 'player' ? detail.value.playerName : null;
}

export function GameHistoryDock({
  roomId,
  matchId,
  gameStarted,
  players = [],
  teamNames,
  variant = 'dock',
  showOverview = true,
  summaryOverride = null,
  includeSummaryFetch = true,
  defaultOpen = false,
  onClose,
  hideOpenPage = false,
}: GameHistoryDockProps) {
  const t = useTranslations('gameHistoryDock');
  const trumpT = useTranslations('blowControls');
  const chomboT = useTranslations('chomboReport');
  const getActionLabel = (actionType: GameHistoryReplayActionType) =>
    t(ACTION_TYPE_MESSAGE_KEYS[actionType] as never);
  const getDetailLabel = (
    key: string,
    values?: Record<string, boolean | number | string>,
  ) => t(`detailLabels.${key}` as never, values as never);
  const [isMinimized, setIsMinimized] = useState(!defaultOpen);
  const historyEnabled = variant === 'page' || !isMinimized;
  const historyQuery = useMemo(() => (matchId ? { matchId } : {}), [matchId]);
  const { replay, summary, isLoading, error, refresh } = useGameHistory(
    roomId,
    historyEnabled,
    {
      includeSummary: includeSummaryFetch,
      replayQuery: historyQuery,
      summaryQuery: historyQuery,
    },
  );
  const resolvedSummary = summaryOverride ?? summary;
  const orderedRounds = useMemo(
    () => listReplayRounds(replay?.rounds ?? []),
    [replay],
  );

  const displayRounds = useMemo(
    () =>
      variant === 'page'
        ? orderedRounds.filter(({ round }) => round.roundNumber !== null)
        : orderedRounds,
    [orderedRounds, variant],
  );
  const roundScoreDeltas = useMemo(() => {
    const deltasByEventId = new Map<string, Record<string, number>>();
    const totalsByMatch = new Map<
      string | undefined,
      Record<string, number>
    >();

    if (!replay) {
      return deltasByEventId;
    }

    const chronologicalEvents = replay.rounds
      .flatMap((round) =>
        round.events.map((event) => ({ event, matchId: round.matchId })),
      )
      .sort(
        (left, right) =>
          left.event.timestamp.getTime() - right.event.timestamp.getTime(),
      );

    for (const { event, matchId: eventMatchId } of chronologicalEvents) {
      if (event.actionType !== 'round_completed') {
        continue;
      }

      const scoreDetail = event.detailItems.find(
        (detailItem) => detailItem.value.kind === 'scores',
      );

      if (!scoreDetail || scoreDetail.value.kind !== 'scores') {
        continue;
      }

      const currentTotals = extractScoreTotals(scoreDetail.value.scores);
      const previousTotals = totalsByMatch.get(eventMatchId) ?? {};
      const eventDeltas = Object.fromEntries(
        Object.entries(currentTotals).map(([teamKey, total]) => [
          teamKey,
          total - (previousTotals[teamKey] ?? 0),
        ]),
      );

      deltasByEventId.set(event.id, eventDeltas);
      totalsByMatch.set(eventMatchId, { ...previousTotals, ...currentTotals });
    }

    return deltasByEventId;
  }, [replay]);
  const formattedHistoryWindow = useMemo(() => {
    if (!resolvedSummary?.firstTimestamp || !resolvedSummary.lastTimestamp) {
      return t('unknownTimeWindow');
    }

    return `${resolvedSummary.firstTimestamp.toLocaleString()} - ${resolvedSummary.lastTimestamp.toLocaleString()}`;
  }, [resolvedSummary?.firstTimestamp, resolvedSummary?.lastTimestamp, t]);

  const formatTeam = (team: number | null | undefined) => {
    if (team === null || team === undefined) {
      return null;
    }

    if (team === 0 || team === 1) {
      return getTeamDisplayName(team as Team, teamNames, (fallbackTeam) =>
        t(fallbackTeam === 0 ? 'teamRed' : 'teamBlack'),
      );
    }

    return t('teamValue', { team: team + 1 });
  };

  const resolvePlayerName = useCallback(
    (
      seatId: string | null | undefined,
      fallbackName?: string | null,
    ): string | null => {
      if (!seatId) {
        return null;
      }

      const currentName = players
        .find((player) => player.seatId === seatId)
        ?.name.trim();
      const summaryName = resolvedSummary?.playerNames[seatId]?.trim();
      const storedName = fallbackName?.trim();

      return storedName || currentName || summaryName || null;
    },
    [players, resolvedSummary?.playerNames],
  );

  const formatPlayer = (
    seatId: string | null | undefined,
    fallbackName?: string | null,
  ) => {
    if (!seatId) {
      return null;
    }

    return resolvePlayerName(seatId, fallbackName) ?? t('participant');
  };

  const formatTrump = (trump: unknown) => {
    if (typeof trump !== 'string' || trump.length === 0) {
      return null;
    }

    return trumpT(trump as never);
  };
  const summaryStatusLabel = !resolvedSummary
    ? t('statusInProgress')
    : resolvedSummary.status === 'completed'
      ? t('statusCompleted')
      : t('statusInProgress');
  const summaryWinnerLabel = !resolvedSummary
    ? t('noWinner')
    : formatTeam(resolvedSummary.winningTeam) ?? t('noWinner');
  const summaryLastActionLabel = !resolvedSummary?.lastActionType
    ? t('noLastAction')
    : getActionLabel(resolvedSummary.lastActionType);

  const formatEventWindow = (
    start: Date | null | undefined,
    end: Date | null | undefined,
  ) =>
    `${start?.toLocaleTimeString() ?? '--:--'} - ${
      end?.toLocaleTimeString() ?? '--:--'
    }`;

  const formatDeclarationSetCount = useCallback((value: string | null | undefined) => {
    if (!value) {
      return null;
    }

    const match = value
      .trim()
      .match(/^(\d+(?:\.\d+)?)\s*(?:pairs?|pair\(s\)|sets?|set\(s\)|組)?$/i);

    if (!match) {
      return null;
    }

    return t('setCount', { count: Number(match[1]) });
  }, [t]);

  const formatDeclaration = (value: unknown) => {
    if (typeof value !== 'string' || value.length === 0) {
      return null;
    }

    const [pairsPart, trumpPart] = value.split(' / ');
    if (!trumpPart) {
      return formatDeclarationSetCount(value) ?? formatTrump(value) ?? value;
    }
    const maybeTrump =
      trumpPart && trumpPart.length > 0 ? formatTrump(trumpPart) : null;

    return [formatDeclarationSetCount(pairsPart) ?? pairsPart, maybeTrump]
      .filter(Boolean)
      .join(' / ');
  };

  const roundTableRows = useMemo(
    () =>
      orderedRounds
        .filter(({ round }) => round.roundNumber !== null)
        .map(({ round, key, matchNumber }) => {
          const events = [...round.events].sort(
            (left, right) => left.timestamp.getTime() - right.timestamp.getTime(),
          );
          const playStartedEvent = events.find(
            (event) => event.actionType === 'play_phase_started',
          );
          const latestDeclarationEvent = [...events]
            .reverse()
            .find((event) => event.actionType === 'blow_declared');
          const scoreEvent = [...events]
            .reverse()
            .find((event) => event.actionType === 'round_completed');
          const scoreDetail = scoreEvent?.detailItems.find(
            (detailItem) => detailItem.value.kind === 'scores',
          );
          const totals = scoreDetail?.value.kind === 'scores'
            ? extractScoreTotals(scoreDetail.value.scores)
            : {};
          const deltas = scoreEvent
            ? roundScoreDeltas.get(scoreEvent.id)
            : undefined;
          const scores = Object.entries(totals)
            .map(([teamKey]) => {
              const team = Number(teamKey);

              return Number.isNaN(team)
                ? null
                : { team, delta: deltas?.[teamKey] ?? null };
            })
            .filter(
              (score): score is { team: number; delta: number | null } =>
                Boolean(score),
            )
            .sort((left, right) => left.team - right.team);
          const latestDeclarationSeatId =
            latestDeclarationEvent?.actorSeatId ?? null;
          const playStartedSeatId =
            getPlayerDetailSeatId(playStartedEvent, 'winner')
            ?? playStartedEvent?.actorSeatId
            ?? null;
          const blowerId = latestDeclarationSeatId ?? playStartedSeatId;
          const blowerStoredName =
            getPlayerNameFromActionData(
              latestDeclarationEvent,
              latestDeclarationSeatId,
            )
            ?? getPlayerDetailName(playStartedEvent, 'winner')
            ?? getPlayerNameFromActionData(playStartedEvent, playStartedSeatId);
          const blowerName =
            resolvePlayerName(blowerId, blowerStoredName);
          const declarationValue =
            getTextDetail(latestDeclarationEvent, 'highestDeclaration')
            ?? getTextDetail(latestDeclarationEvent, 'declaration');
          const [pairsPart, trumpPart] = declarationValue?.split(' / ') ?? [];
          const declaration = declarationValue
            ? [
                formatDeclarationSetCount(pairsPart) ?? pairsPart,
                trumpPart ? trumpT(trumpPart as never) : null,
              ].filter(Boolean).join(' / ')
            : t('unknownValue');

          return {
            key,
            matchNumber,
            roundNumber: round.roundNumber!,
            blower: blowerId
              ? blowerName
                ?? players.find((player) => player.seatId === blowerId)?.name
                ?? t('participant')
              : t('participant'),
            declaration,
            scores,
            events,
          };
        }),
    [
      formatDeclarationSetCount,
      orderedRounds,
      players,
      resolvePlayerName,
      roundScoreDeltas,
      t,
      trumpT,
    ],
  );
  const hasDisplayEvents =
    variant === 'page' ? displayRounds.length > 0 : roundTableRows.length > 0;

  const formatScores = (
    value: Record<string, unknown> | null,
    roundDeltas?: Record<string, number>,
  ) => {
    if (!value) {
      return null;
    }

    const teamValues = Object.entries(value)
      .map(([teamKey, teamValue]) => {
        if (
          !teamValue ||
          typeof teamValue !== 'object' ||
          typeof (teamValue as { total?: unknown }).total !== 'number'
        ) {
          return null;
        }

        const roundScore =
          roundDeltas && Object.prototype.hasOwnProperty.call(roundDeltas, teamKey)
            ? roundDeltas[teamKey]
            : null;
        const total = (teamValue as { total: number }).total;
        const teamNumber = Number(teamKey);
        const teamLabel = Number.isNaN(teamNumber)
          ? teamKey
          : formatTeam(teamNumber);

        return `${teamLabel ?? teamKey}: ${
          roundScore === null
            ? t('scoreTotalValue', { total })
            : t('scoreValue', { play: roundScore, total })
        }`;
      })
      .filter((entry): entry is string => Boolean(entry));

    if (teamValues.length === 0) {
      return null;
    }

    return teamValues.join(', ');
  };

  const formatDetailValue = (
    detailItem: GameHistoryReplayDetailItem,
    event?: GameHistoryReplayEvent,
  ) => {
    switch (detailItem.value.kind) {
      case 'text':
        if (
          detailItem.labelKey === 'declaration' ||
          detailItem.labelKey === 'highestDeclaration'
        ) {
          return formatDeclaration(detailItem.value.text);
        }
        if (detailItem.labelKey === 'revealBroken') {
          return getDetailLabel(detailItem.value.text);
        }
        return detailItem.value.text;
      case 'player':
        return formatPlayer(
          detailItem.value.seatId,
          detailItem.value.playerName,
        );
      case 'team':
        return formatTeam(detailItem.value.team);
      case 'trump':
        return formatTrump(detailItem.value.trump);
      case 'number':
        return detailItem.value.value === null
          ? null
          : String(detailItem.value.value);
      case 'cards':
        return detailItem.value.cards.length > 0
          ? detailItem.value.cards.join(', ')
          : null;
      case 'scores':
        return formatScores(
          detailItem.value.scores,
          event?.actionType === 'round_completed'
            ? roundScoreDeltas.get(event.id)
            : undefined,
        );
      default:
        return null;
    }
  };

  const getEventDetails = (event: GameHistoryReplayEvent) =>
    event.detailItems
      .map((detailItem) => {
        const renderedValue = formatDetailValue(detailItem, event);
        if (!renderedValue) {
          return null;
        }

        return `${getDetailLabel(detailItem.labelKey)}: ${renderedValue}`;
      })
      .filter((entry): entry is string => Boolean(entry));

  const getDetailValue = (
    event: GameHistoryReplayEvent,
    labelKey: string,
  ) => {
    const detailItem = event.detailItems.find(
      (item) => item.labelKey === labelKey,
    );

    return detailItem ? formatDetailValue(detailItem, event) : null;
  };

  const formatEventSummary = (event: GameHistoryReplayEvent) => {
    const player =
      formatPlayer(
        event.actorSeatId,
        getPlayerNameFromActionData(event, event.actorSeatId),
      ) ?? t('unknownPlayer');

    switch (event.actionType) {
      case 'game_started':
        return t('summaries.game_started' as never, {
          firstBlow: getDetailValue(event, 'firstBlow') ?? t('unknownPlayer'),
          pointsToWin: getDetailValue(event, 'pointsToWin') ?? '-',
        } as never);
      case 'blow_declared':
        return t('summaries.blow_declared' as never, {
          player,
          declaration: getDetailValue(event, 'declaration') ?? t('unknownValue'),
        } as never);
      case 'blow_passed':
        return t('summaries.blow_passed' as never, { player } as never);
      case 'play_phase_started':
        return t('summaries.play_phase_started' as never, {
          player: getDetailValue(event, 'winner') ?? player,
          trump: getDetailValue(event, 'trump') ?? t('unknownValue'),
        } as never);
      case 'card_played':
        return t('summaries.card_played' as never, {
          player,
          card: getDetailValue(event, 'card') ?? t('unknownValue'),
        } as never);
      case 'field_recovered':
        return t('summaries.field_recovered' as never);
      case 'field_completed':
        return t('summaries.field_completed' as never, {
          winner: getDetailValue(event, 'winner') ?? t('unknownPlayer'),
          team: getDetailValue(event, 'winnerTeam') ?? t('unknownValue'),
        } as never);
      case 'chombo_reported': {
        const violation = getDetailValue(event, 'violation');
        const violationKey = violation
          ? CHOMBO_VIOLATION_MESSAGE_KEYS[violation]
          : undefined;
        return t('summaries.chombo_reported' as never, {
          player,
          violator: getDetailValue(event, 'violator') ?? t('unknownPlayer'),
          violation: violationKey
            ? chomboT(violationKey as never)
            : (violation ?? t('unknownValue')),
          team: getDetailValue(event, 'awardedTeam') ?? t('unknownValue'),
        } as never);
      }
      case 'open_failed':
        return t('summaries.open_failed' as never, {
          player,
          team: getDetailValue(event, 'awardedTeam') ?? t('unknownValue'),
        } as never);
      case 'round_completed':
        return t('summaries.round_completed' as never, {
          team: getDetailValue(event, 'declaringTeam') ?? t('unknownValue'),
        } as never);
      case 'round_cancelled':
        return t('summaries.round_cancelled' as never);
      case 'round_reset':
        return t('summaries.round_reset' as never);
      case 'broken_hand_revealed':
        return t('summaries.broken_hand_revealed' as never, {
          player,
          nextPlayer: getDetailValue(event, 'nextPlayer') ?? t('unknownPlayer'),
        } as never);
      case 'game_over':
        return t('summaries.game_over' as never, {
          team: getDetailValue(event, 'winnerTeam') ?? t('unknownValue'),
        } as never);
      case 'player_stats_updated':
        return t('summaries.player_stats_updated' as never, {
          updated: getDetailValue(event, 'updated') ?? '0',
          failed: getDetailValue(event, 'failed') ?? '0',
        } as never);
      case 'player_joined':
        return t('summaries.player_joined' as never, { player } as never);
      case 'player_reconnected':
        return t('summaries.player_reconnected' as never, { player } as never);
      case 'player_left':
        return t('summaries.player_left' as never, { player } as never);
      default:
        return event.summary;
    }
  };

  const getRoundHighlights = (round: GameHistoryReplayRound) => {
    const highlights = new Set<string>();
    const candidateEvents = [
      [...round.events].reverse().find((event) => event.actionType === 'game_over'),
      [...round.events]
        .reverse()
        .find((event) => event.actionType === 'round_completed'),
      [...round.events]
        .reverse()
        .find((event) => event.actionType === 'round_cancelled'),
    ].filter((event): event is GameHistoryReplayEvent => Boolean(event));

    for (const event of candidateEvents) {
      for (const detail of getEventDetails(event).slice(0, 2)) {
        highlights.add(detail);
      }
    }

    return [...highlights].slice(0, 4);
  };

  const renderEventItem = (
    event: GameHistoryReplayEvent,
    roundNumber: number | null,
  ) => {
    const eventDetails =
      variant === 'dock'
        ? getEventDetails(event).filter((detail) => detail.startsWith(`${getDetailLabel('scores')}:`))
        : getEventDetails(event);

    return (
      <li key={event.id} className={styles.eventItem}>
        <div className={styles.eventMetaRow}>
          <div className={styles.eventTimestamp}>
            {event.timestamp.toLocaleTimeString()}
          </div>
          <div className={styles.eventBadges}>
            <span className={styles.eventBadge}>
              {roundNumber === null
                ? t('preGame')
                : t('round', { round: roundNumber })}
            </span>
            <span className={styles.eventBadge}>
              {getActionLabel(event.actionType)}
            </span>
          </div>
        </div>
        <div className={styles.eventSummary}>
          <SuitMarks>{formatEventSummary(event)}</SuitMarks>
        </div>
        {eventDetails.length > 0 ? (
          <div className={styles.eventDetails}>
            {eventDetails.map((detail) => (
              <span key={`${event.id}-${detail}`} className={styles.detailChip}>
                <SuitMarks>{detail}</SuitMarks>
              </span>
            ))}
          </div>
        ) : null}
      </li>
    );
  };

  const extractViewerHand = (event: GameHistoryReplayEvent): string[] => {
    const hand = event.actionData.viewerStartingHand;

    return Array.isArray(hand)
      ? hand.filter((card): card is string => typeof card === 'string')
      : [];
  };

  const renderHandSnapshot = (
    label: string,
    hand: string[],
    keyPrefix: string,
  ) => (
    <div className={styles.startingHandPanel}>
      <span className={styles.startingHandLabel}>{label}</span>
      {hand.length > 0 ? (
        <div className={styles.startingHandCards}>
          {hand.map((card, index) => (
            <CardFace
              key={`${keyPrefix}-${card}-${index}`}
              card={card}
              className={styles.startingHandCard}
            />
          ))}
        </div>
      ) : (
        <span className={styles.startingHandEmpty}>{t('noStartingHand')}</span>
      )}
    </div>
  );

  const renderBidHistory = (events: GameHistoryReplayEvent[]) => {
    const auctions = buildRoundBidHistory(events);
    if (auctions.length === 0) {
      return null;
    }

    return (
      <details className={styles.bidHistory}>
        <summary>{t('bidHistory')}</summary>
        {auctions.map((auction) => (
          <div key={auction.id} className={styles.bidAuction}>
            {auction.redealt ? (
              <p className={styles.bidRedealt}>{t('bidRedealt')}</p>
            ) : null}
            <ol className={styles.bidList}>
              {auction.actions.map(({ event, passed, role, won }) => (
                <li key={event.id} className={styles.bidItem}>
                  <span className={styles.bidPlayer}>
                    <span className={styles.bidPlayerName}>
                      {formatPlayer(
                        event.actorSeatId,
                        getPlayerNameFromActionData(event, event.actorSeatId),
                      ) ?? t('unknownPlayer')}
                    </span>
                    {role ? (
                      <span className={styles.bidRole}>
                        {t(role === 'first' ? 'firstBidder' : 'lastBidder')}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className={`${styles.bidValue} ${
                      passed ? styles.bidPassed : won ? styles.bidWon : ''
                    }`}
                  >
                    {passed ? (
                      t('bidPass')
                    ) : (
                      <SuitMarks>
                        {getDetailValue(event, 'declaration') ??
                          t('unknownValue')}
                      </SuitMarks>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </details>
    );
  };

  const renderRoundTimeline = (
    round: GameHistoryReplayRound,
    events: GameHistoryReplayEvent[],
  ) => {
    const items: ReactNode[] = [];
    const snapshots = round.handSnapshots ?? [];
    let renderedInitialHand = snapshots.length > 0;

    events.forEach((event) => {
      const hand = snapshots.length ? [] : extractViewerHand(event);
      const isBrokenHand = event.actionType === 'broken_hand_revealed';

      if (hand.length > 0 && !isBrokenHand && !renderedInitialHand) {
        items.push(
          <li
            key={`${event.id}-starting-hand`}
            className={styles.handSnapshotItem}
          >
            {renderHandSnapshot(
              t('startingHand'),
              hand,
              `${event.id}-starting-hand`,
            )}
          </li>,
        );
        renderedInitialHand = true;
      }

      items.push(renderEventItem(event, round.roundNumber));

      if (hand.length > 0 && isBrokenHand) {
        items.push(
          <li
            key={`${event.id}-redealt-hand`}
            className={styles.handSnapshotItem}
          >
            {renderHandSnapshot(
              t('redealtHand'),
              hand,
              `${event.id}-redealt-hand`,
            )}
          </li>,
        );
      }
    });

    if (!renderedInitialHand && items.length > 0) {
      items.unshift(
        <li
          key={`${round.roundNumber ?? 'pre-game'}-starting-hand-fallback`}
          className={styles.handSnapshotItem}
        >
          {renderHandSnapshot(
            t('startingHand'),
            round.viewerStartingHand ?? [],
            `${round.roundNumber ?? 'pre-game'}-starting-hand-fallback`,
          )}
        </li>,
      );
    }

    return snapshots.length ? <>
      <GameHistoryHands snapshots={snapshots} />
      <details className={styles.timelineDetails}>
        <summary>{t('showEventTimeline')}</summary>
        <ul className={styles.eventList}>{items}</ul>
      </details>
    </> : <ul className={styles.eventList}>{items}</ul>;
  };

  if (variant === 'dock' && isMinimized) {
    return (
      <div className={styles.minimized}>
        <button
          type="button"
          className={styles.minimizedButton}
          onClick={() => setIsMinimized(false)}
        >
          {t('title')}
          {replay ? ` (${replay.totalEntries})` : ''}
        </button>
      </div>
    );
  }

  return (
    <div
      className={
        variant === 'page'
          ? `${styles.panel} ${styles.panelPage}`
          : styles.panel
      }
    >
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>{t('title')}</h3>
          <p className={styles.subtitle}>
            {resolvedSummary
              ? t('summary', {
                  rounds: resolvedSummary.roundNumbers.length,
                  entries: resolvedSummary.totalEntries,
                })
              : gameStarted
                ? t('live')
                : t('waiting')}
          </p>
        </div>
        <div className={styles.actions}>
          {variant === 'dock' && !hideOpenPage ? (
            <Link
              href={`/game-history/${roomId}`}
              className={styles.openPageLink}
            >
              {t('openPage')}
            </Link>
          ) : null}
          <button
            type="button"
            className={styles.actionButton}
            onClick={() => void refresh()}
            disabled={isLoading}
          >
            {t('refresh')}
          </button>
          {variant === 'dock' ? (
            <button
              type="button"
              className={styles.actionButton}
              onClick={() => {
                if (onClose) {
                  onClose();
                  return;
                }
                setIsMinimized(true);
              }}
            >
              {t('minimize')}
            </button>
          ) : null}
        </div>
      </div>

      {isLoading && !replay ? (
        <div className={styles.state}>{t('loading')}</div>
      ) : error ? (
        <div className={styles.stateError}>{error}</div>
      ) : !hasDisplayEvents ? (
        <div className={styles.state}>{t('empty')}</div>
      ) : (
        <div className={styles.content}>
          {variant === 'page' && showOverview && resolvedSummary ? (
            <>
              <div className={styles.pageOverview}>
                <div className={styles.overviewCard}>
                  <span className={styles.overviewLabel}>{t('overviewStatus')}</span>
                  <span className={styles.overviewValueSmall}>{summaryStatusLabel}</span>
                </div>
                <div className={styles.overviewCard}>
                  <span className={styles.overviewLabel}>{t('overviewWinner')}</span>
                  <span className={styles.overviewValueSmall}>{summaryWinnerLabel}</span>
                </div>
                <div className={styles.overviewCard}>
                  <span className={styles.overviewLabel}>{t('overviewLastAction')}</span>
                  <span className={styles.overviewValueSmall}>{summaryLastActionLabel}</span>
                </div>
                <div className={styles.overviewCard}>
                  <span className={styles.overviewLabel}>{t('overviewEntries')}</span>
                  <span className={styles.overviewValue}>{resolvedSummary.totalEntries}</span>
                </div>
                <div className={styles.overviewCard}>
                  <span className={styles.overviewLabel}>{t('overviewRounds')}</span>
                  <span className={styles.overviewValue}>{resolvedSummary.roundNumbers.length}</span>
                </div>
                <div className={styles.overviewCardWide}>
                  <span className={styles.overviewLabel}>{t('overviewWindow')}</span>
                  <span className={styles.overviewValueSmall}>{formattedHistoryWindow}</span>
                </div>
              </div>
            </>
          ) : null}
          {variant === 'page' && displayRounds.length > 0 ? (
            <section className={styles.roundSections}>
              <h4 className={styles.breakdownTitle}>{t('roundBreakdown')}</h4>
              <div className={styles.roundSectionList}>
                {displayRounds.map(({ round, key, matchNumber }, index) => {
                  const chronologicalEvents = [...round.events].sort(
                    (left, right) =>
                      left.timestamp.getTime() - right.timestamp.getTime(),
                  );
                  const roundHighlights = getRoundHighlights(round);
                  const roundSummaryHighlights = roundHighlights.slice(0, 2);
                  const roundWindow = formatEventWindow(
                    round.startedAt ?? chronologicalEvents[0]?.timestamp,
                    round.endedAt ?? chronologicalEvents.at(-1)?.timestamp,
                  );

                  return (
                    <details
                      key={key}
                      className={styles.roundSection}
                      open={index === 0}
                    >
                      <summary className={styles.roundSectionSummary}>
                        <div className={styles.roundSectionHeading}>
                          <span className={styles.roundSectionTitle}>
                            {matchNumber === null
                              ? null
                              : `${t('match', { match: matchNumber })} · `}
                            {round.roundNumber === null
                              ? t('preGame')
                              : t('round', { round: round.roundNumber })}
                          </span>
                          <span className={styles.roundSectionWindow}>
                            {roundWindow}
                          </span>
                        </div>
                        <div className={styles.roundSectionMetrics}>
                          {roundSummaryHighlights.map((highlight) => (
                            <span
                              key={`${round.roundNumber}-summary-${highlight}`}
                              className={styles.badge}
                            >
                              <SuitMarks>{highlight}</SuitMarks>
                            </span>
                          ))}
                        </div>
                      </summary>
                      <div className={styles.roundSectionBody}>
                        {roundHighlights.length > 0 ? (
                          <div className={styles.breakdown}>
                            {roundHighlights.map((highlight) => (
                              <span key={`${round.roundNumber}-${highlight}`} className={styles.badge}>
                                <SuitMarks>{highlight}</SuitMarks>
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {renderBidHistory(chronologicalEvents)}
                        {renderRoundTimeline(round, chronologicalEvents)}
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          ) : null}
          {variant !== 'page' ? (
            <div className={styles.roundTableWrapper}>
              <table className={styles.roundTable}>
                <thead>
                  <tr>
                    <th scope="col">{t('roundTableRound')}</th>
                    <th scope="col">{t('roundTableBlower')}</th>
                    <th scope="col">{t('roundTableBid')}</th>
                    <th scope="col">{t('roundTableScore')}</th>
                  </tr>
                </thead>
                <tbody>
                  {roundTableRows.map((row, index) => {
                    const bidHistory = renderBidHistory(row.events);

                    return (
                      <Fragment key={row.key}>
                        {row.matchNumber !== null &&
                        row.matchNumber !==
                          roundTableRows[index - 1]?.matchNumber ? (
                          <tr className={styles.matchRow}>
                            <th scope="rowgroup" colSpan={4}>
                              {t('match', { match: row.matchNumber })}
                            </th>
                          </tr>
                        ) : null}
                        <tr className={bidHistory ? styles.roundResultRow : undefined}>
                          <th scope="row">{row.roundNumber}</th>
                          <td>{row.blower}</td>
                          <td><SuitMarks>{row.declaration}</SuitMarks></td>
                          <td>
                            {row.scores.length > 0 ? (
                              <div className={styles.roundTeamScores}>
                                {row.scores.map(({ team, delta }) => (
                                  <div
                                    key={team}
                                    className={`${styles.roundTeamScore} ${
                                      team === 0 ? styles.teamRed : styles.teamBlack
                                    }`}
                                  >
                                    <span className={styles.roundTeamLabel}>
                                      {formatTeam(team)}
                                    </span>
                                    <strong className={styles.roundTeamDelta}>
                                      {delta === null ? '—' : delta > 0 ? `+${delta}` : delta}
                                    </strong>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className={styles.roundInProgress}>
                                {t('roundInProgress')}
                              </span>
                            )}
                          </td>
                        </tr>
                        {bidHistory ? (
                          <tr>
                            <td colSpan={4}>{bidHistory}</td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
