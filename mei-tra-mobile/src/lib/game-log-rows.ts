import type {
  GameHistoryReplayEventContract,
  GameHistoryReplayViewContract,
} from '@meitra/contracts/game-history';
import type { Team, TeamNames } from '@meitra/contracts/game';
import { listReplayRounds } from '@meitra/game-client/replay-rounds';
import { buildRoundBidHistory } from '@meitra/game-client/round-bid-history';
import type { MobilePlayer } from '@/types/game';

import { getTeamDisplayName } from './team-labels';
import { trumpLabel } from './trump-labels';
import { t } from '@/i18n';

/**
 * Derives the round-summary table shown in 対局ログ, mirroring the web dock
 * (mei-tra-frontend/components/game/GameHistoryDock.tsx).
 *
 * Kept as a pure function, separate from the renderer, so the interesting parts
 * — score deltas, the blower fallback chain, bid reformatting — are unit
 * testable. The mobile test setup cannot render React Native components.
 */
export interface RoundScoreCell {
  team: Team;
  label: string;
  /** Formatted delta: '+3', '-1', '—', or null while the round is unfinished. */
  delta: string | null;
}

export interface RoundRow {
  key: string;
  /** Set only when the replay holds several matches of a rematched room. */
  matchNumber: number | null;
  roundNumber: number;
  blower: string;
  bid: string;
  scores: RoundScoreCell[];
  inProgress: boolean;
  auctions: BidAuctionRow[];
}

export interface BidAuctionRow {
  id: string;
  redealt: boolean;
  actions: {
    id: string;
    player: string;
    role: 'first' | 'last' | null;
    bid: string;
    passed: boolean;
    won: boolean;
  }[];
}

/** One pro-mode incident (chombo report, broken hand) in the replay log. */
export interface ProEventRow {
  id: string;
  timestamp: string;
  text: string;
}

const violationLabelKeys: Record<string, string> = {
  'negri-forget': 'chomboReport.negriForget',
  'wrong-suit': 'chomboReport.wrongSuit',
  'four-jack': 'chomboReport.fourJack',
  'last-tanzen': 'chomboReport.lastTanzen',
};

function getTextDetail(
  event: GameHistoryReplayEventContract | undefined,
  labelKey: string,
): string | null {
  if (!event) return null;
  const item = event.detailItems.find((detail) => detail.labelKey === labelKey);
  if (!item) return null;
  const value = item.value as { kind?: string; text?: string; name?: string };
  return value?.text ?? value?.name ?? null;
}

function playerNamesOf(
  event: GameHistoryReplayEventContract | undefined,
): Record<string, string> {
  const names = event?.actionData?.playerNames;
  return typeof names === 'object' && names !== null
    ? (names as Record<string, string>)
    : {};
}

/**
 * Cumulative per-team totals carried on a `round_completed` event, keyed by
 * team. Ported from `extractScoreTotals`.
 */
function extractScoreTotals(
  event: GameHistoryReplayEventContract,
): Record<string, number> | null {
  const item = event.detailItems.find((detail) => detail.labelKey === 'scores');
  if (!item) return null;
  const value = item.value as {
    kind?: string;
    scores?: Record<string, { total?: number }>;
  };
  if (!value?.scores) return null;

  const totals: Record<string, number> = {};
  for (const [team, score] of Object.entries(value.scores)) {
    if (typeof score?.total === 'number') totals[team] = score.total;
  }
  return Object.keys(totals).length > 0 ? totals : null;
}

/**
 * Walks every `round_completed` event in chronological order and turns the
 * cumulative totals into per-round deltas.
 *
 * NOTE: the contract types `timestamp` as an ISO string (web maps it to a
 * `Date` first), so this parses rather than calling `.getTime()`.
 */
function buildScoreDeltas(
  replay: GameHistoryReplayViewContract,
): Map<string, Record<string, number>> {
  const completions = replay.rounds
    .flatMap((round) =>
      round.events.map((event) => ({ event, matchId: round.matchId })),
    )
    .filter(({ event }) => event.actionType === 'round_completed')
    .sort(
      (a, b) => Date.parse(a.event.timestamp) - Date.parse(b.event.timestamp),
    );

  const deltas = new Map<string, Record<string, number>>();
  const totalsByMatch = new Map<string | undefined, Record<string, number>>();

  for (const { event, matchId } of completions) {
    const totals = extractScoreTotals(event);
    if (!totals) continue;

    const previous = totalsByMatch.get(matchId) ?? {};
    const delta: Record<string, number> = {};
    for (const [team, total] of Object.entries(totals)) {
      delta[team] = total - (previous[team] ?? 0);
    }
    deltas.set(event.id, delta);
    totalsByMatch.set(matchId, totals);
  }

  return deltas;
}

/** '6 pair(s) / herz' → '6組 / ヘル (♥)' */
export function formatBid(rawBid: string | null): string {
  if (!rawBid) return t('common.unknown');

  const [countPart, trumpPart] = rawBid.split(' / ');
  const match = countPart
    ?.trim()
    .match(/^(\d+(?:\.\d+)?)\s*(?:pairs?|pair\(s\)|sets?|set\(s\)|組)?$/i);

  const count = match ? t('game.pairsSuffix', { count: match[1] }) : countPart?.trim();
  const trump = trumpPart ? trumpLabel(trumpPart.trim()) : null;

  if (count && trump) return `${count} / ${trump}`;
  return count || trump || t('common.unknown');
}

function formatDelta(delta: number | undefined): string {
  if (delta === undefined) return '—';
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

function buildBidAuctionRows(
  events: GameHistoryReplayEventContract[],
  players: MobilePlayer[],
): BidAuctionRow[] {
  const chronological = [...events].sort(
    (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp),
  );
  return buildRoundBidHistory(chronological).map((auction) => ({
    id: auction.id,
    redealt: auction.redealt,
    actions: auction.actions.map(({ event, passed, role, won }) => ({
      id: event.id,
      player: resolvePlayerName(
        event.actorSeatId ? playerNamesOf(event)[event.actorSeatId] : null,
        event.actorSeatId,
        players,
      ),
      role,
      bid: passed
        ? t('gameLog.bidPass')
        : formatBid(getTextDetail(event, 'declaration')),
      passed,
      won,
    })),
  }));
}

export function replayRoundLabel(
  roundNumber: number | null,
  matchNumber: number | null,
): string {
  const round =
    roundNumber === null
      ? t('gameLog.preGame')
      : t('gameLog.roundN', { n: roundNumber });
  return matchNumber === null
    ? round
    : `${t('gameLog.matchN', { n: matchNumber })} · ${round}`;
}

export function buildRoundTableRows(
  replay: GameHistoryReplayViewContract | null,
  players: MobilePlayer[] = [],
  teamNames?: TeamNames,
): RoundRow[] {
  if (!replay) return [];

  const scoreDeltas = buildScoreDeltas(replay);

  return listReplayRounds(replay.rounds)
    // The pre-game bucket has no round number; web filters it out of the table.
    .filter(({ round }) => round.roundNumber !== null)
    .map(({ round, key, matchNumber }) => {
      const declarations = round.events.filter(
        (event) => event.actionType === 'blow_declared',
      );
      const declaration = declarations[declarations.length - 1];
      const playStarted = round.events.find(
        (event) => event.actionType === 'play_phase_started',
      );
      const completions = round.events.filter(
        (event) => event.actionType === 'round_completed',
      );
      const completion = completions[completions.length - 1];

      // Blower fallback chain, matching web.
      const blower =
        (declaration?.actorSeatId
          ? playerNamesOf(declaration)[declaration.actorSeatId]
          : null) ??
        getTextDetail(playStarted, 'winner') ??
        (playStarted?.actorSeatId
          ? playerNamesOf(playStarted)[playStarted.actorSeatId]
          : null) ??
        players.find(
          (player) => player.seatId === declaration?.actorSeatId,
        )
          ?.name ??
        t('common.player');

      const bid = formatBid(
        getTextDetail(declaration, 'highestDeclaration') ??
          getTextDetail(declaration, 'declaration'),
      );

      const delta = completion ? scoreDeltas.get(completion.id) : undefined;

      return {
        key,
        matchNumber,
        roundNumber: round.roundNumber as number,
        blower,
        bid,
        inProgress: !completion,
        auctions: buildBidAuctionRows(round.events, players),
        scores: ([0, 1] as Team[]).map((team) => ({
          team,
          label: getTeamDisplayName(team, teamNames),
          delta: completion ? formatDelta(delta?.[String(team)]) : null,
        })),
      };
    });
}

/**
 * The replay log deliberately prefers the name stored with the event over the
 * current seat holder, so a seat that changed hands still reads correctly
 * (web: GameHistoryDock's resolvePlayerName).
 */
function resolvePlayerName(
  storedName: string | null | undefined,
  seatId: string | null | undefined,
  players: MobilePlayer[],
): string {
  return (
    storedName?.trim() ||
    players.find((player) => player.seatId === seatId)?.name.trim() ||
    t('common.player')
  );
}

function getPlayerDetailName(
  event: GameHistoryReplayEventContract,
  labelKey: string,
  players: MobilePlayer[],
): string {
  const item = event.detailItems.find((detail) => detail.labelKey === labelKey);
  if (item?.value.kind !== 'player') return t('common.player');
  return resolvePlayerName(item.value.playerName, item.value.seatId, players);
}

function getTeamDetailLabel(
  event: GameHistoryReplayEventContract,
  labelKey: string,
  teamNames?: TeamNames,
): string {
  const item = event.detailItems.find((detail) => detail.labelKey === labelKey);
  if (item?.value.kind !== 'team') return t('common.unknown');
  const { team } = item.value;
  if (team !== 0 && team !== 1) return t('common.unknown');
  return getTeamDisplayName(team, teamNames);
}

function proEventText(
  event: GameHistoryReplayEventContract,
  players: MobilePlayer[],
  teamNames?: TeamNames,
): string | null {
  const actor = resolvePlayerName(
    event.actorSeatId ? playerNamesOf(event)[event.actorSeatId] : null,
    event.actorSeatId,
    players,
  );

  if (event.actionType === 'chombo_reported') {
    const violation = getTextDetail(event, 'violation');
    const violationKey = violation ? violationLabelKeys[violation] : undefined;
    return t('gameLog.chomboReported', {
      player: actor,
      violator: getPlayerDetailName(event, 'violator', players),
      violation: violationKey
        ? t(violationKey)
        : (violation ?? t('common.unknown')),
      team: getTeamDetailLabel(event, 'awardedTeam', teamNames),
    });
  }

  if (event.actionType === 'open_failed') {
    return t('gameLog.openFailed', {
      player: actor,
      team: getTeamDetailLabel(event, 'awardedTeam', teamNames),
    });
  }

  if (event.actionType === 'broken_hand_revealed') {
    return t('gameLog.brokenHandRevealed', {
      player: actor,
      nextPlayer: getPlayerDetailName(event, 'nextPlayer', players),
    });
  }

  return null;
}

/**
 * Chombo reports, failed opens and broken-hand reveals, oldest first. Web
 * renders them in the replay timeline; without these a mobile player reviewing
 * a pro game never sees that they happened.
 */
export function buildProEventRows(
  replay: GameHistoryReplayViewContract | null,
  players: MobilePlayer[] = [],
  teamNames?: TeamNames,
): ProEventRow[] {
  if (!replay) return [];

  return replay.rounds
    .flatMap((round) => round.events)
    .filter(
      (event) =>
        event.actionType === 'chombo_reported' ||
        event.actionType === 'open_failed' ||
        event.actionType === 'broken_hand_revealed',
    )
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
    .map((event) => {
      const text = proEventText(event, players, teamNames);
      return text
        ? { id: event.id, timestamp: event.timestamp, text }
        : null;
    })
    .filter((row): row is ProEventRow => row !== null);
}
