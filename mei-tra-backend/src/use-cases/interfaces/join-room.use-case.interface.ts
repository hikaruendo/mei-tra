import type { RoundSettlement } from '@contracts/game';
import { AuthenticatedUser } from '../../types/user.types';
import {
  DomainPlayer,
  TeamScores,
  Field,
  GamePhase,
  BlowState,
  CompletedField,
  TeamNames,
} from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';
import { Room, RoomStatus } from '../../types/room.types';
import { SessionUser } from '../../types/session.types';

type Nullable<T> = T | null | undefined;

export interface JoinRoomRequest {
  socketId: string;
  targetRoomId: string;
  currentRoomId?: string;
  authenticatedUser?: Nullable<AuthenticatedUser>;
}

export interface PreviousRoomNotification {
  roomId: string;
  seatId: SeatId;
}

export interface ResumeGamePayload {
  message: string;
  gameState: {
    matchId?: string;
    players: DomainPlayer[];
    gamePhase: GamePhase;
    currentField: Field | null;
    currentTurnSeatId: SeatId | null;
    blowState: BlowState;
    teamScores: TeamScores;
    roundSettlement: RoundSettlement | null;
    negriCard: string | null;
    negriSeatId: SeatId | null;
    revealedHands: Record<string, string[]>;
    openDeclared: boolean;
    openResolved: boolean;
    fields: CompletedField[] | undefined;
    roomId: string;
    pointsToWin: number;
    teamNames?: TeamNames;
  };
}

export interface JoinRoomSuccess {
  room: Room;
  isHost: boolean;
  roomStatus: RoomStatus | undefined;
  roomsList: Room[];
  resumeGame?: ResumeGamePayload;
}

export interface JoinRoomResponse {
  success: boolean;
  errorMessage?: string;
  normalizedUser?: SessionUser;
  previousRoomNotification?: PreviousRoomNotification;
  data?: JoinRoomSuccess;
}

export interface IJoinRoomUseCase {
  execute(request: JoinRoomRequest): Promise<JoinRoomResponse>;
}
