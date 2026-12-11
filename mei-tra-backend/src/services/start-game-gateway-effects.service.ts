import { Inject, Injectable } from '@nestjs/common';
import {
  GAME_START_TURN_REVEAL_DELAY_MS,
  type GameStartedPayload,
  type UpdatePhasePayload,
} from '@contracts/game';
import { GatewayEvent } from '../use-cases/interfaces/gateway-event.interface';
import { DomainPlayer } from '../types/game.types';
import type { SeatId } from '../types/identity.types';
import { IRoomService } from './interfaces/room-service.interface';
import { RoomUpdateGatewayEffectsService } from './room-update-gateway-effects.service';
import { resolvePlayersWithOwnHands } from '../use-cases/helpers/player-resolution.helper';

interface BuildStartGameEventsParams {
  roomId: string;
  players: DomainPlayer[];
  pointsToWin: number;
  updatePhase: UpdatePhasePayload;
  currentTurnSeatId: SeatId;
  /** False when no seated human wants the reveal; the turn goes out at once. */
  firstTurnRevealEnabled: boolean;
}

@Injectable()
export class StartGameGatewayEffectsService {
  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
    private readonly roomUpdateGatewayEffectsService: RoomUpdateGatewayEffectsService,
  ) {}

  async buildEvents({
    roomId,
    players,
    pointsToWin,
    updatePhase,
    currentTurnSeatId,
    firstTurnRevealEnabled,
  }: BuildStartGameEventsParams): Promise<GatewayEvent[]> {
    const room = await this.roomService.getRoom(roomId);
    const roomGameState = await this.roomService.getRoomGameState(roomId);
    const { transportPlayers, ownHandEvents } = resolvePlayersWithOwnHands(
      roomGameState,
      roomId,
      players,
      { roomPlayers: room?.players },
    );

    const gameStartedPayload: GameStartedPayload = {
      matchId: roomGameState.getState().matchId ?? undefined,
      roomId,
      players: transportPlayers,
      pointsToWin,
      teamNames: room?.settings.teamNames,
      gameMode: room?.settings.gameMode ?? 'normal',
      currentTurnSeatId,
    };
    const roomEvents = room
      ? await this.roomUpdateGatewayEffectsService.buildRoomEvents({
          room,
          statePlayers: players,
          scope: 'room',
          roomId,
        })
      : [];
    const roomsList = await this.roomService.listRooms();

    return [
      ...roomEvents,
      this.roomUpdateGatewayEffectsService.buildRoomsListEvent({
        rooms: roomsList,
        scope: 'all',
      }),
      {
        scope: 'room',
        roomId,
        event: 'game-started',
        payload: gameStartedPayload,
      },
      // game-started でクライアントは前の対局の状態を捨てるので、配った手札はその後に送る。
      ...ownHandEvents,
      {
        scope: 'room',
        roomId,
        event: 'update-phase',
        payload: updatePhase,
      },
      {
        scope: 'room',
        roomId,
        event: 'update-turn',
        payload: currentTurnSeatId,
        // Held back so clients can play the first-turn reveal; the seat is
        // already in `game-started` for clients that animate it. When nobody
        // seated wants the reveal, the turn goes out immediately.
        ...(firstTurnRevealEnabled
          ? { delayMs: GAME_START_TURN_REVEAL_DELAY_MS }
          : {}),
      },
    ];
  }
}
