import type { GameHistoryHandSnapshotContract } from '@contracts/game-history';
import { GamePhase, TeamNames, TeamScores } from './game.types';
import type { SeatId } from './identity.types';

export const GAME_HISTORY_ACTION_TYPES = [
  'game_started',
  'blow_declared',
  'blow_passed',
  'play_phase_started',
  'card_played',
  'field_recovered',
  'field_completed',
  'chombo_reported',
  'open_failed',
  'round_completed',
  'round_cancelled',
  'round_reset',
  'broken_hand_revealed',
  'game_over',
  'player_stats_updated',
] as const;

export type GameHistoryActionType = (typeof GAME_HISTORY_ACTION_TYPES)[number];

export const GAME_HISTORY_REPLAY_MEMBERSHIP_ACTION_TYPES = [
  'player_joined',
  'player_reconnected',
  'player_left',
] as const;

export type GameHistoryReplayMembershipActionType =
  (typeof GAME_HISTORY_REPLAY_MEMBERSHIP_ACTION_TYPES)[number];

export type GameHistoryReplayActionType =
  | GameHistoryActionType
  | GameHistoryReplayMembershipActionType;

export interface GameHistoryContext {
  roundNumber: number;
  gamePhase: GamePhase;
  currentTurnSeatId: SeatId | null;
  teamScores?: TeamScores;
}

export interface GameHistoryEntry {
  id: string;
  roomId: string;
  gameStateId: string;
  actionType: GameHistoryActionType;
  actorSeatId: SeatId | null;
  actorKeySnapshot: string | null;
  actionData: Record<string, unknown>;
  timestamp: Date;
}

export interface GameHistoryQuery {
  actionType?: GameHistoryActionType;
  actorSeatId?: SeatId;
  roundNumber?: number;
  limit?: number;
  since?: Date;
  until?: Date;
  matchId?: string;
}

export interface GameHistorySummary {
  roomId: string;
  totalEntries: number;
  byActionType: Partial<Record<GameHistoryReplayActionType, number>>;
  actorSeatIds: SeatId[];
  playerNames: Record<string, string>;
  teamNames?: TeamNames;
  status: 'completed' | 'in_progress';
  winningTeam: number | null;
  lastActionType: GameHistoryReplayActionType | null;
  roundNumbers: number[];
  firstTimestamp: Date | null;
  lastTimestamp: Date | null;
}

export interface RecentGameHistoryItem {
  matchId: string;
  roomId: string;
  roomName: string;
  completedAt: Date;
  roundCount: number;
  totalEntries: number;
  teamNames?: TeamNames;
  winningTeam: number | null;
  lastActionType: GameHistoryActionType | null;
}

export interface GameHistoryReplayRound {
  roundNumber: number | null;
  startedAt: Date | null;
  endedAt: Date | null;
  viewerStartingHand?: string[];
  handSnapshots?: GameHistoryHandSnapshotContract[];
  actionTypes: GameHistoryReplayActionType[];
  actorSeatIds: SeatId[];
  entries: GameHistoryEntry[];
  events: GameHistoryReplayEvent[];
}

export interface GameHistoryReplayView {
  roomId: string;
  totalEntries: number;
  rounds: GameHistoryReplayRound[];
}

export interface GameStartedReplayDetails {
  firstBlowSeatId: SeatId | null;
  startedBySeatId: SeatId | null;
  pointsToWin: number | null;
}

export interface BlowDeclaredReplayDetails {
  declaration: Record<string, unknown> | null;
  currentHighestDeclaration: Record<string, unknown> | null;
}

export interface BlowPassedReplayDetails {
  lastPasserSeatId: SeatId | null;
  actedCount: number | null;
}

export interface PlayPhaseStartedReplayDetails {
  winnerSeatId: SeatId | null;
  currentTrump: string | null;
  revealBrokenRequired: boolean;
}

export interface CardPlayedReplayDetails {
  card: string | null;
  fieldCards: string[];
  baseCard: string | null;
}

export interface FieldCompletedReplayDetails {
  winnerSeatId: SeatId | null;
  winnerTeam: number | null;
  cards: string[];
}

export interface FieldRecoveredReplayDetails {
  reason: string | null;
  fieldIndex: number | null;
  abandonedCards: string[];
}

export interface ChomboReportedReplayDetails {
  violatorSeatId: SeatId | null;
  violationType: string | null;
  isCorrect: boolean;
  awardedTeam: number | null;
}

export interface OpenFailedReplayDetails {
  hand: string[];
  awardedTeam: number | null;
}

export interface RoundCompletedReplayDetails {
  declaringTeam: number | null;
  teamScores: Record<string, unknown> | null;
}

export interface RoundCancelledReplayDetails {
  highestDeclaration: Record<string, unknown> | null;
}

export interface RoundResetReplayDetails {
  nextDealerSeatId: SeatId | null;
}

export interface BrokenHandRevealedReplayDetails {
  nextSeatId: SeatId | null;
  nextBlowIndex: number | null;
}

export interface GameOverReplayDetails {
  winningTeam: number | null;
  finalScores: Record<string, unknown> | null;
}

export interface PlayerStatsUpdatedReplayDetails {
  winningTeam: number | null;
  updatedPlayers: string[];
  skippedPlayers: string[];
  updatedCount: number;
  failedCount: number;
}

export interface PlayerMembershipReplayDetails {
  seatId: SeatId | null;
  playerName: string | null;
}

export type GameHistoryReplayDetailValue =
  | {
      kind: 'text';
      text: string;
    }
  | {
      kind: 'player';
      seatId: SeatId | null;
      playerName: string | null;
    }
  | {
      kind: 'team';
      team: number | null;
    }
  | {
      kind: 'trump';
      trump: string | null;
    }
  | {
      kind: 'number';
      value: number | null;
    }
  | {
      kind: 'cards';
      cards: string[];
    }
  | {
      kind: 'scores';
      scores: Record<string, unknown> | null;
    };

export interface GameHistoryReplayDetailItem {
  labelKey: string;
  value: GameHistoryReplayDetailValue;
}

type GameHistoryReplayEventBase<
  TAction extends GameHistoryReplayActionType,
  TKind extends
    | 'lifecycle'
    | 'blow'
    | 'play'
    | 'round'
    | 'stats'
    | 'membership',
  TDetails,
> = {
  id: string;
  timestamp: Date;
  actionType: TAction;
  kind: TKind;
  actorSeatId: SeatId | null;
  roundNumber: number | null;
  gamePhase: GamePhase | null;
  summary: string;
  details: TDetails;
  detailItems: GameHistoryReplayDetailItem[];
  context?: GameHistoryContext;
  actionData: Record<string, unknown>;
};

export type GameHistoryReplayEvent =
  | GameHistoryReplayEventBase<
      'game_started',
      'lifecycle',
      GameStartedReplayDetails
    >
  | GameHistoryReplayEventBase<
      'blow_declared',
      'blow',
      BlowDeclaredReplayDetails
    >
  | GameHistoryReplayEventBase<'blow_passed', 'blow', BlowPassedReplayDetails>
  | GameHistoryReplayEventBase<
      'play_phase_started',
      'blow',
      PlayPhaseStartedReplayDetails
    >
  | GameHistoryReplayEventBase<'card_played', 'play', CardPlayedReplayDetails>
  | GameHistoryReplayEventBase<
      'field_recovered',
      'play',
      FieldRecoveredReplayDetails
    >
  | GameHistoryReplayEventBase<
      'field_completed',
      'play',
      FieldCompletedReplayDetails
    >
  | GameHistoryReplayEventBase<
      'chombo_reported',
      'play',
      ChomboReportedReplayDetails
    >
  | GameHistoryReplayEventBase<'open_failed', 'play', OpenFailedReplayDetails>
  | GameHistoryReplayEventBase<
      'round_completed',
      'round',
      RoundCompletedReplayDetails
    >
  | GameHistoryReplayEventBase<
      'round_cancelled',
      'round',
      RoundCancelledReplayDetails
    >
  | GameHistoryReplayEventBase<'round_reset', 'round', RoundResetReplayDetails>
  | GameHistoryReplayEventBase<
      'broken_hand_revealed',
      'blow',
      BrokenHandRevealedReplayDetails
    >
  | GameHistoryReplayEventBase<'game_over', 'lifecycle', GameOverReplayDetails>
  | GameHistoryReplayEventBase<
      'player_stats_updated',
      'stats',
      PlayerStatsUpdatedReplayDetails
    >
  | GameHistoryReplayEventBase<
      'player_joined',
      'membership',
      PlayerMembershipReplayDetails
    >
  | GameHistoryReplayEventBase<
      'player_reconnected',
      'membership',
      PlayerMembershipReplayDetails
    >
  | GameHistoryReplayEventBase<
      'player_left',
      'membership',
      PlayerMembershipReplayDetails
    >;

export interface CreateGameHistoryEntry {
  matchId?: string;
  sequenceNo?: number;
  roomId: string;
  gameStateId?: string;
  actionType: GameHistoryActionType;
  actorSeatId?: SeatId | null;
  actionData?: Record<string, unknown>;
}

/** 対局ログに含まれる手札の公開範囲を決める読取結果。 */
export interface GameHistoryMatchAccess {
  matchId: string;
  status: 'in_progress' | 'completed' | 'abandoned';
  /** この対局で本人が座った席。COMだけの行しかなければnull。 */
  seatIndex: number | null;
}

/** 本人が参加して終わった対局。履歴の一覧は対局ごとに並ぶ。 */
export interface RecentCompletedMatch {
  matchId: string;
  roomId: string;
  roomName: string;
  teamNames?: TeamNames;
  completedAt: Date;
  winningTeam: number | null;
}

/** 部屋の対局の期間。部屋の入退室ログを対局ごとに切り分けるのに使う。 */
export interface RoomMatchPeriod {
  matchId: string;
  status: GameHistoryMatchAccess['status'];
  startedAt: Date;
  completedAt: Date | null;
}
