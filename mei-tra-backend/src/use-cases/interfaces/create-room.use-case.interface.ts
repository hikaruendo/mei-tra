import type { ComPersonalityChoices } from '@contracts/room';
import { AuthenticatedUser } from '../../types/user.types';
import { ComStrength, GameMode, Room } from '../../types/room.types';
import { RoomPlayer } from '../../types/room.types';

export interface CreateRoomRequest {
  roomName: string;
  pointsToWin: number;
  gameMode?: GameMode;
  comStrength?: ComStrength;
  comPersonalities?: ComPersonalityChoices;
  playerName?: string;
  socketId: string;
  authenticatedUser?: AuthenticatedUser | null;
}

export interface CreateRoomResponse {
  success: boolean;
  errorMessage?: string;
  data?: {
    room: Room;
    roomsList: Room[];
    hostPlayer: RoomPlayer;
  };
}

export interface ICreateRoomUseCase {
  execute(request: CreateRoomRequest): Promise<CreateRoomResponse>;
}
