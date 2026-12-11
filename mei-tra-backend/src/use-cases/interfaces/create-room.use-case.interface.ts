import { AuthenticatedUser } from '../../types/user.types';
import { ComLevel, GameMode, Room } from '../../types/room.types';
import { RoomPlayer } from '../../types/room.types';

export interface CreateRoomRequest {
  roomName: string;
  pointsToWin: number;
  gameMode?: GameMode;
  comLevel?: ComLevel;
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
