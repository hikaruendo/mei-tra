import { allowsRoomAction } from '../domain/room-lifecycle';
import { Inject, Injectable } from '@nestjs/common';
import type { FieldContract } from '@contracts/game';
import type { RoomContract, RoomSyncPayload } from '@contracts/room';
import { GatewayEvent } from '../use-cases/interfaces/gateway-event.interface';
import { resolveRoomTransportPlayers } from '../use-cases/helpers/player-resolution.helper';
import { DomainPlayer } from '../types/game.types';
import { Room } from '../types/room.types';
import { TransportPlayer } from '../adapters/player-adapters';
import { toRoomContract, toRoomContracts } from '../adapters/room-adapters';
import { toFieldContract } from '../adapters/game-contract-adapters';
import { IRoomService } from './interfaces/room-service.interface';

interface RoomUpdateGatewayView {
  latestMatchId?: string | null;
  room: RoomContract;
  players: TransportPlayer[];
  currentField: FieldContract | null;
}

interface BuildRoomsListEventParams {
  rooms: Room[];
  scope: 'all' | 'socket';
  socketId?: string;
}

interface BuildRoomEventsParams {
  room: Room;
  statePlayers?: DomainPlayer[];
  scope: 'room' | 'socket';
  roomId?: string;
  socketId?: string;
}

interface BuildPlayersEventParams {
  players: TransportPlayer[];
  scope: 'room' | 'socket';
  roomId?: string;
  socketId?: string;
}

@Injectable()
export class RoomUpdateGatewayEffectsService {
  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
  ) {}

  async buildRoomView(
    room: Room,
    options?: { statePlayers?: DomainPlayer[] },
  ): Promise<RoomUpdateGatewayView> {
    const roomGameState = await this.roomService.getRoomGameState(room.id);
    const lifecycle = allowsRoomAction(room, 'lobby')
      ? await this.roomService.getRoomLifecycleSnapshot(room.id)
      : null;
    const currentRoom = lifecycle
      ? { ...room, status: lifecycle.status }
      : room;
    const state = roomGameState.getState();
    const players = resolveRoomTransportPlayers(roomGameState, currentRoom, {
      statePlayers: lifecycle
        ? state.players
        : (options?.statePlayers ?? state.players),
    });

    return {
      latestMatchId: lifecycle
        ? lifecycle.latestMatchId
        : (state.matchId ?? null),
      players,
      room: toRoomContract(currentRoom, { players }),
      currentField:
        state.gamePhase === 'play' && state.playState?.currentField
          ? toFieldContract(state.playState.currentField)
          : null,
    };
  }

  buildRoomsListView(rooms: Room[]): RoomContract[] {
    return toRoomContracts(rooms);
  }

  buildRoomsListEvent({
    rooms,
    scope,
    socketId,
  }: BuildRoomsListEventParams): GatewayEvent {
    return {
      scope,
      socketId,
      event: 'rooms-list',
      payload: this.buildRoomsListView(rooms),
    };
  }

  buildRoomSyncEvent(params: {
    roomView: RoomUpdateGatewayView;
    scope: 'room' | 'socket';
    roomId?: string;
    socketId?: string;
  }): GatewayEvent {
    const { roomView, scope, roomId, socketId } = params;
    const payload: RoomSyncPayload = {
      room: roomView.room,
      players: roomView.players,
      latestMatchId: roomView.latestMatchId,
    };

    return {
      scope,
      roomId: scope === 'room' ? (roomId ?? roomView.room.id) : undefined,
      socketId: scope === 'socket' ? socketId : undefined,
      event: 'room-sync',
      payload,
    };
  }

  buildPlayersEvent({
    players,
    scope,
    roomId,
    socketId,
  }: BuildPlayersEventParams): GatewayEvent {
    return {
      scope,
      roomId,
      socketId,
      event: 'update-players',
      payload: players,
    };
  }

  async buildRoomEvents({
    room,
    statePlayers,
    scope,
    roomId,
    socketId,
  }: BuildRoomEventsParams): Promise<GatewayEvent[]> {
    const roomView = await this.buildRoomView(room, { statePlayers });
    const roomSyncEvent = this.buildRoomSyncEvent({
      roomView,
      scope,
      roomId,
      socketId,
    });
    return [
      roomSyncEvent,
      ...(roomView.currentField
        ? [
            {
              scope,
              roomId: scope === 'room' ? (roomId ?? room.id) : undefined,
              socketId: scope === 'socket' ? socketId : undefined,
              event: 'field-updated',
              payload: roomView.currentField,
            },
          ]
        : []),
    ];
  }
}
