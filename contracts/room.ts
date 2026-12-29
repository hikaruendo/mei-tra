import {
  isComPersonalityName,
  type ComPersonalityName,
  type PlayerContract,
  type Team,
  type TeamNames,
} from './game';
import type { SeatId } from './ids';

export const GAME_MODES = ['normal', 'pro'] as const;

export const DEFAULT_POINTS_TO_WIN = 17;
export const MIN_POINTS_TO_WIN = 1;
export const MAX_POINTS_TO_WIN = 999;

export function isPointsToWin(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) &&
    value >= MIN_POINTS_TO_WIN && value <= MAX_POINTS_TO_WIN;
}

export type GameMode = (typeof GAME_MODES)[number];

export function isGameMode(value: unknown): value is GameMode {
  return GAME_MODES.includes(value as GameMode);
}

/** normal: the rule-based COM. strong: the COM that searches imagined deals. */
export const COM_STRENGTHS = ['normal', 'strong'] as const;

export type ComStrength = (typeof COM_STRENGTHS)[number];

export function isComStrength(value: unknown): value is ComStrength {
  return COM_STRENGTHS.includes(value as ComStrength);
}

/**
 * The personality the host chose for COM 1, COM 2 and COM 3, in that order.
 * null leaves that COM to the server, which deals one out for each match.
 */
export type ComPersonalityChoices = (ComPersonalityName | null)[];

/** Leaves every COM to the server. A host fills one seat, so there are three. */
export const AUTO_COM_PERSONALITIES: ComPersonalityChoices = [null, null, null];

export function isComPersonalityChoices(
  value: unknown,
): value is ComPersonalityChoices {
  return (
    Array.isArray(value) &&
    value.length <= AUTO_COM_PERSONALITIES.length &&
    value.every((choice) => choice === null || isComPersonalityName(choice))
  );
}

export type RoomStatusContract =
  | 'waiting'
  | 'ready'
  | 'playing'
  | 'finished'
  | 'abandoned';

export interface RoomPlayerContract extends PlayerContract {
  isReady: boolean;
  isHost: boolean;
  joinedAt: string;
}

export interface RoomSettingsContract {
  maxPlayers: number;
  isPrivate: boolean;
  password: string | null;
  pointsToWin: number;
  allowSpectators: boolean;
  gameMode?: GameMode;
  comStrength?: ComStrength;
  /** つよいCOMの部屋でだけ使う。 */
  comPersonalities?: ComPersonalityChoices;
  teamNames?: TeamNames;
}

export interface UpdateTeamNamesPayload {
  roomId: string;
  teamNames: TeamNames;
}

export interface RoomContract {
  id: string;
  name: string;
  hostSeatId: SeatId;
  status: RoomStatusContract;
  players: RoomPlayerContract[];
  settings: RoomSettingsContract;
  createdAt: string;
  updatedAt: string;
  lastActivityAt: string;
  /** 対局中の部屋の一覧にだけ付く。意味は GameStatePayload の同名の項目と同じ。 */
  joinSeatOwnerIds?: (string | null)[];
}

export interface RoomSyncPayload {
  /** 部屋の状態と同時に読んだ最新対局ID。初回開始前はnull。未指定の通知は復元判定に使わない。 */
  latestMatchId?: string | null;
  room: RoomContract;
  players: PlayerContract[];
}

export interface RoomPlayerJoinedPayload {
  seatId: SeatId;
  roomId: string;
  isHost: boolean;
}

export interface GamePlayerJoinedPayload {
  seatId: SeatId;
  roomId: string;
  isHost: boolean;
  roomStatus?: RoomStatusContract;
  isSelf?: boolean;
  team?: Team;
  name?: string;
  isCOM?: boolean;
  isReady?: boolean;
}
