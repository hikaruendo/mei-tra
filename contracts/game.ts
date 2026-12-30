import type { SeatId } from './ids';
import type { GameMode } from './room';

export type Team = 0 | 1;

export type TeamNames = Partial<Record<Team, string>>;

export type TransportGamePhase = 'deal' | 'blow' | 'play' | 'round-end' | 'waiting' | null;

export type TrumpType = 'tra' | 'herz' | 'daiya' | 'club' | 'zuppe';

export interface ConnectionUserContract {
  socketId: string;
  seatId: SeatId;
  name: string;
  userId?: string;
  isAuthenticated?: boolean;
}

/** How a つよい COM leans in this match: 強気 / キリ温存 / 堅実 / 気まぐれ. */
export const COM_PERSONALITY_NAMES = [
  'bold',
  'trump-saver',
  'steady',
  'whimsical',
] as const;

export type ComPersonalityName = (typeof COM_PERSONALITY_NAMES)[number];

/** A client must ignore a name it does not know: the server may add more. */
export function isComPersonalityName(
  value: unknown,
): value is ComPersonalityName {
  return COM_PERSONALITY_NAMES.includes(value as ComPersonalityName);
}

export interface PlayerContract extends ConnectionUserContract {
  team: Team;
  /** 席の手札の枚数。中身は本人には hand-updated / yourHand、観戦者には spectatorHands で届く。 */
  handCount: number;
  isHost?: boolean;
  isPasser?: boolean;
  isCOM?: boolean;
  /** 対局中のつよいCOMの席にだけ付く。待合室では RoomSettingsContract の comPersonalities を見る。 */
  comPersonality?: ComPersonalityName;
  hasBroken?: boolean;
  hasRequiredBroken?: boolean;
}

export interface BlowDeclarationContract {
  seatId: SeatId;
  team?: Team;
  trumpType: TrumpType;
  numberOfPairs: number;
  timestamp: number;
}

export interface BlowActionContract {
  type: 'declare' | 'pass';
  seatId: SeatId;
  trumpType?: TrumpType;
  numberOfPairs?: number;
  timestamp: number;
}

export interface BlowStateContract {
  currentTrump: TrumpType | null;
  currentHighestDeclaration: BlowDeclarationContract | null;
  declarations: BlowDeclarationContract[];
  actionHistory: BlowActionContract[];
  lastPasserSeatId: SeatId | null;
  isRoundCancelled: boolean;
  currentBlowIndex: number;
}

export interface FieldContract {
  cards: string[];
  playedBySeatIds: SeatId[];
  baseCard: string;
  baseSuit?: string;
  dealerSeatId: SeatId;
  declaredSuit?: string;
  isComplete: boolean;
}

export interface CompletedFieldContract {
  cards: string[];
  winnerSeatId: SeatId;
  winnerTeam: Team;
  dealerSeatId: SeatId;
}

export interface TransportTeamScore {
  play: number;
  total: number;
}

export interface TransportTeamScores {
  [key: number]: TransportTeamScore;
}

export interface GameStatePayload {
  /** game_matches.id。未指定は対局IDを送らないサーバーとの互換用。 */
  matchId?: string;
  players: PlayerContract[];
  gamePhase: TransportGamePhase;
  currentField: FieldContract | null;
  currentTurnSeatId: SeatId | null;
  blowState: BlowStateContract;
  teamScores: TransportTeamScores;
  roundSettlement?: RoundSettlement | null;
  youSeatId: SeatId | null;
  /** 受け取った本人の手札。席に座っていない接続には付かない。 */
  yourHand?: string[];
  /** 観戦者のスナップショットにだけ付く、全席の手札。 */
  spectatorHands?: Partial<Record<SeatId, string[]>>;
  isSpectator?: boolean;
  /**
   * 観戦者のスナップショットにだけ付く。「参加」を出す席ごとに、押せる人の userId。
   * null は誰でも押せる席。通信が切れて本人を待っている席も null で入り、押した人には
   * サーバーが理由を返す。参加できない部屋では空になる。
   */
  joinSeatOwnerIds?: (string | null)[];
  negriCard: string | null;
  negriSeatId: SeatId | null;
  revealedAgari?: string | null;
  revealedHands?: Partial<Record<SeatId, string[]>>;
  openDeclared?: boolean;
  openResolved?: boolean;
  gameOver?: GameOverPayload | null;
  fields: CompletedFieldContract[];
  roomId: string;
  hostSeatId: SeatId;
  pointsToWin: number;
  teamNames?: TeamNames;
  gameMode?: GameMode;
}

/** 本人の手札が変わったときに、その席に座っている本人にだけ送る。 */
export interface HandUpdatedPayload {
  roomId: string;
  seatId: SeatId;
  hand: string[];
}

export interface BlowUpdatedPayload {
  declarations: BlowDeclarationContract[];
  actionHistory?: BlowActionContract[];
  currentHighest: BlowDeclarationContract | null;
  lastPasserSeatId: SeatId | null;
}

export interface SyncGameStatePayload {
  roomId?: string;
}

export type ReconnectionFailureCode =
  | 'roomUnavailable'
  | 'sessionInvalid'
  | 'stateInconsistent';

export type BackToLobbyPayload =
  | { code: ReconnectionFailureCode; reason?: never }
  | { reason: 'rematch-preparation'; code?: never };

export interface UpdatePhasePayload {
  phase: TransportGamePhase;
  scores: TransportTeamScores;
  winner: Team | null;
  currentHighestDeclaration?: BlowDeclarationContract | null;
  currentTrump?: TrumpType | null;
}

export interface RequestAgariPayload {
  roomId: string;
}

export interface RevealAgariPayload {
  roomId: string;
  agari: string;
  /**
   * Fixed English prompt. The web and mobile clients in this repository ignore
   * it: they show their own translated prompt (`game.negriPrompt`), and in pro
   * mode they show none. It stays for app versions already installed that
   * still display it.
   */
  message: string;
  seatId: SeatId;
}

export interface BrokenPayload {
  nextSeatId: SeatId;
  players: PlayerContract[];
  gamePhase?: TransportGamePhase;
}

export interface BrokenHandRevealedPayload {
  seatId: SeatId;
  hand: string[];
}

export interface FieldCompletePayload {
  winnerSeatId: SeatId;
  field: CompletedFieldContract;
  nextSeatId: SeatId;
}

export interface PlayCardPayload {
  roomId: string;
  card: string;
}

export interface CardPlayedPayload {
  seatId: SeatId;
  card: string;
  field: FieldContract;
  players: PlayerContract[];
  nextSeatId?: SeatId;
}

export type UpdateTurnPayload = SeatId;

export interface TurnAckPayload {
  roomId?: string;
}

export interface RoundResultsPayload {
  scores: TransportTeamScores;
  settlement: RoundSettlement;
}

export type RoundSettlement = {
  /** trueの間は加点前。ホストの確認で得点を反映する。未指定は反映済み。 */
  scorePending?: boolean;
} & (
  | {
      roundNumber: number;
      kind: 'play' | 'open';
      declaringTeam: Team;
      declaredPairs: number;
      playedFieldsWon: number;
      awardedUnplayedFields: number;
      wonFields: number;
      calculatedPoints: number;
      awardedTeam: Team;
      pointsAwarded: number;
    }
  | {
      roundNumber: number;
      kind: 'chombo-correct' | 'chombo-incorrect' | 'failed-open';
      awardedTeam: Team;
      pointsAwarded: number;
      /** 指摘内容の正本。未設定の結果には指摘の詳細を表示しない。 */
      chomboReport?: Pick<ChomboResolvedPayload, 'reporterSeatId' | 'violatorSeatId' | 'violationType'> & {
        /** 指摘時点の表示名。席の交代後も指摘者と対象者を保持する。 */
        reporterName?: string;
        violatorName?: string;
      };
    });

export interface RoundCancelledPayload {
  nextDealerSeatId: SeatId;
  players: PlayerContract[];
  reason?: 'all-passed' | 'field-recovery';
  currentTrump?: TrumpType | null;
  currentHighestDeclaration?: BlowDeclarationContract | null;
  blowDeclarations?: BlowDeclarationContract[];
  actionHistory?: BlowActionContract[];
}

export interface NewRoundStartedPayload {
  players: PlayerContract[];
  currentTurnSeatId: SeatId;
  gamePhase: TransportGamePhase;
  currentField: FieldContract | null;
  completedFields: CompletedFieldContract[];
  negriCard: string | null;
  negriSeatId: SeatId | null;
  revealedAgari: string | null;
  currentTrump: TrumpType | null;
  currentHighestDeclaration: BlowDeclarationContract | null;
  blowDeclarations: BlowDeclarationContract[];
}

export interface GameOverPayload {
  /** game_matches.id。未指定は対局IDを送らないサーバーとの互換用。 */
  matchId?: string;
  winner: string;
  winningTeam?: Team;
  finalScores: TransportTeamScores;
}

export interface GameStartedPayload {
  /** game_matches.id。未指定は対局IDを送らないサーバーとの互換用。 */
  matchId?: string;
  roomId: string;
  players: PlayerContract[];
  pointsToWin: number;
  teamNames?: TeamNames;
  gameMode?: GameMode;
  currentTurnSeatId?: SeatId;
}

/**
 * `update-turn` is held back by this much at game start so clients can play
 * the first-turn reveal animation. The animation may outlast it — clients do
 * not abort the reveal when the rebroadcast repeats its own seat — but it
 * must end before COM's earliest first action (this delay + pacing margin +
 * COM think time).
 */
export const GAME_START_TURN_REVEAL_DELAY_MS = 5000;

/**
 * The blow phase ends with a beat before the play phase opens: the winning
 * bid is left on screen, then the trump, the agari and the negri prompt
 * arrive together. Everything the transition produces — including the
 * winner's hand with the agari added — is held for this long, so the state
 * never runs ahead of the presentation that explains it.
 */
export const PLAY_PHASE_REVEAL_DELAY_MS = 3000;

export interface PlaySetupCompletePayload {
  negriCard: string;
  negriSeatId: SeatId;
  startingSeatId: SeatId;
}

export type ChomboViolationType =
  | 'negri-forget'
  | 'wrong-suit'
  | 'four-jack'
  | 'last-tanzen';

/**
 * Development scenarios: one per chombo, plus a hand whose open fails. A failed
 * open is not a chombo; it scores for the other team on the spot.
 */
export type DevChomboScenarioType = ChomboViolationType | 'failed-open';

export interface DevChomboScenarioPayload {
  roomId: string;
  violationType: DevChomboScenarioType;
}

export interface ReportChomboPayload {
  roomId: string;
  violatorSeatId: SeatId;
  violationType: ChomboViolationType;
}

export interface DeclareOpenPayload {
  roomId: string;
}

/**
 * A valid open settles the remaining fields for the declaring team. A failed
 * open gives `awardedTeam` 5 points. Either way the round ends.
 */
export type OpenDeclaredPayload =
  | { declarerSeatId: SeatId; hand: string[]; valid: true }
  | { declarerSeatId: SeatId; hand: string[]; valid: false; awardedTeam: Team };

export interface ChomboResolvedPayload {
  /** ホストの確認を待つ加点予定。未指定は反映済み。 */
  scorePending?: boolean;
  violatorSeatId: SeatId;
  reporterSeatId: SeatId;
  violationType: ChomboViolationType;
  isCorrect: boolean;
  awardedTeam: Team;
  scores: TransportTeamScores;
}

export interface GameMessagePayload {
  message: string;
}

export interface PlayerLeftPayload {
  seatId: SeatId;
  roomId: string;
}

export interface PlayerDisconnectedPayload extends PlayerLeftPayload {
  playerName?: string;
}

export interface PlayerConvertedToComPayload {
  seatId: SeatId;
  playerName: string;
  message: string;
}

export interface TurnPingPayload {
  roomId: string;
  seatId: SeatId;
}

export interface PlayerIdlePayload {
  roomId: string;
  seatId: SeatId;
  playerName?: string;
  idleMs?: number;
}
