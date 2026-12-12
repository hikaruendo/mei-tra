import type { MatchId, SeatId } from './identity.types';

export type Team = 0 | 1;

export type TeamNames = Partial<Record<Team, string>>;

export interface PlayerIdentity {
  seatId: SeatId;
  name: string;
}

export interface PlayerConnectionMetadata {
  socketId: string; // Connection/session identifier only
  userId?: string; // Canonical authenticated account ID
  isAuthenticated?: boolean;
}

export interface PlayerGameplayState {
  hand: string[];
  team: Team;
  isPasser: boolean;
  isCOM?: boolean;
  hasBroken?: boolean;
  hasRequiredBroken?: boolean;
}

export interface DomainPlayer extends PlayerIdentity, PlayerGameplayState {}

export interface TeamScore {
  play: number;
  total: number;
}

export interface TeamScores {
  [key: number]: TeamScore;
}

export type TrumpType = 'tra' | 'herz' | 'daiya' | 'club' | 'zuppe';

export interface BlowDeclaration {
  seatId: SeatId;
  team?: Team;
  trumpType: TrumpType;
  numberOfPairs: number;
  timestamp: number;
}

export interface BlowAction {
  type: 'declare' | 'pass';
  seatId: SeatId;
  trumpType?: TrumpType;
  numberOfPairs?: number;
  timestamp: number;
}

export interface BlowState {
  currentTrump: TrumpType | null;
  currentHighestDeclaration: BlowDeclaration | null;
  declarations: BlowDeclaration[];
  actionHistory: BlowAction[];
  lastPasserSeatId?: SeatId | null;
  isRoundCancelled: boolean;
  currentBlowIndex: number;
}

export interface Field {
  cards: string[];
  playedBySeatIds: SeatId[];
  baseCard: string;
  baseSuit?: string;
  dealerSeatId: SeatId;
  declaredSuit?: string;
  isComplete: boolean;
}

export interface CompletedField {
  cards: string[];
  winnerSeatId: SeatId;
  winnerTeam: Team;
  dealerSeatId: SeatId;
}

export interface FieldIdentity {
  roundNumber: number;
  fieldIndex: number;
  attemptId: string;
}

export interface FieldCheckpoint extends FieldIdentity {
  /**
   * Immutable rollback data captured before the first play in a field. Runtime
   * hands/currentField remain authoritative; this snapshot is never updated and
   * is cleared when the field completes or recovery consumes it.
   */
  currentSeatId: SeatId;
  handsBySeatId: Record<string, string[]>;
  currentField: Field;
}

export interface PlayState {
  currentField: Field | null;
  negriCard: string | null;
  negriSeatId?: SeatId | null;
  neguri: Record<string, string>;
  fields: CompletedField[];
  lastWinnerSeatId?: SeatId | null;
  openDeclared: boolean;
  openDeclarerSeatId?: SeatId | null;
  revealedHands?: Record<string, string[]>;
  openResolved?: boolean;
  fieldCheckpoint?: FieldCheckpoint | null;
  chomboViolations?: ChomboViolation[];
  chomboRoundNumber?: number;
}

export interface PendingBrokenHandReveal {
  seatId: SeatId;
  handSnapshot: string[];
  startedAt: number;
}

export interface ScoreCard {
  value: number;
  suit: '♥' | '♦' | '♠' | '♣';
  isFaceUp: boolean;
}

export interface TeamScoreRecord {
  cards: ScoreCard[];
  rememberedTen: number;
}

export interface ScoreRecord {
  points: number;
  timestamp: Date;
  reason: string;
}

export interface GameOverState {
  winner: string;
  winningTeam?: Team;
  finalScores: Record<Team, TeamScore>;
}

export interface ChomboViolation {
  type: 'negri-forget' | 'wrong-suit' | 'four-jack' | 'last-tanzen';
  violatorSeatId: SeatId;
  timestamp: number;
  reportedBySeatId: SeatId | null;
  isExpired: boolean;
}

export type GamePhase =
  | 'deal'
  | 'blow'
  | 'play'
  | 'round-end'
  | 'waiting'
  | null;

export type GameDecisionKind =
  | 'blow-declare'
  | 'blow-pass'
  | 'negri'
  | 'play'
  | 'base-suit'
  | 'broken-reveal'
  | 'open'
  | 'chombo-report';

/**
 * How a COM seat made a decision. `strong` is the search, or the つよい COM's own
 * rule for the negri. `normal` is the ふつう COM's rule, which a つよい seat also
 * uses when nothing was searched.
 */
export type ComDecisionSource =
  | { level: 'normal'; engine: 'rule'; version: string }
  | { level: 'strong'; engine: 'search' | 'rule'; version: string };

/** One decision by one seat, committed in the same frame as its result. */
export interface GameDecision {
  seatId: SeatId;
  kind: GameDecisionKind;
  card?: string;
  declaration?: { trumpType: TrumpType; numberOfPairs: number };
  baseSuit?: string;
  legal?: boolean;
  com?: ComDecisionSource;
}

export interface GameState {
  version?: number;
  identitySchemaVersion?: 2;
  matchId?: MatchId | null;
  players: DomainPlayer[];
  currentSeatId?: SeatId | null;
  gamePhase: GamePhase;
  deck: string[];
  teamScores: Record<Team, { play: number; total: number }>;
  roundSettlement?: import('@contracts/game').RoundSettlement | null;
  teamScoreRecords: Record<Team, ScoreRecord[]>;
  blowState: BlowState;
  playState?: PlayState;
  pendingBrokenHandReveal?: PendingBrokenHandReveal | null;
  agari?: string;
  roundNumber: number;
  pointsToWin: number;
  gameOver?: GameOverState | null;
  /** Write-only learning log; cleared after each save and never read back. */
  lastAction?: GameDecision | null;
}
