import type {
  ComPersonalityChoices,
  ComStrength,
  GameMode,
} from '@contracts/room';
import { PlayerGameplayState, TeamNames } from './game.types';
import type { SeatId } from './identity.types';
import { SessionUser } from './session.types';

export { isComStrength, isGameMode } from '@contracts/room';

export enum RoomStatus {
  WAITING = 'waiting',
  READY = 'ready',
  PLAYING = 'playing',
  FINISHED = 'finished',
  ABANDONED = 'abandoned',
}

export type { ComStrength, GameMode };

export interface RoomPlayer extends SessionUser, PlayerGameplayState {
  seatId: SeatId;
  participantKey?: string;
  isReady: boolean;
  isHost: boolean;
  joinedAt: Date;
  seatIndex?: number;
}

export interface Room {
  id: string;
  name: string;
  hostSeatId: SeatId;
  status: RoomStatus;
  players: RoomPlayer[];
  settings: RoomSettings;
  createdAt: Date;
  updatedAt: Date;
  lastActivityAt: Date;
  /** Lobby lists only; never stored. See joinSeatOwnerIds in absent-owner. */
  joinSeatOwnerIds?: (string | null)[];
}

export interface RoomSettings {
  maxPlayers: number;
  isPrivate: boolean;
  password: string | null;
  pointsToWin: number;
  allowSpectators: boolean;
  gameMode?: GameMode;
  comStrength?: ComStrength;
  comPersonalities?: ComPersonalityChoices;
  teamNames?: TeamNames;
}

/** Lifecycle, roster and host changes use their atomic domain operations. */
export type RoomMetadataUpdates = Partial<
  Pick<Room, 'name' | 'settings' | 'lastActivityAt'>
>;

export type RoomPlayerUpdates = Partial<
  Pick<
    RoomPlayer,
    | 'name'
    | 'socketId'
    | 'userId'
    | 'isAuthenticated'
    | 'isCOM'
    | 'participantKey'
    | 'team'
    | 'isReady'
  >
>;

/** 部屋の状態と最新の対局を同じDB読取で取得する投影。 */
export interface RoomLifecycleSnapshot {
  status: RoomStatus;
  latestMatchId: string | null;
}
