import { allowsRoomAction } from '../../domain/room-lifecycle';
import { DomainPlayer, PlayerConnectionMetadata } from '../../types/game.types';
import { Room, RoomPlayer } from '../../types/room.types';
import {
  toDomainPlayer,
  toTransportPlayers,
  TransportPlayer,
} from '../../adapters/player-adapters';
import { toRoomContract } from '../../adapters/room-adapters';
import { GatewayEvent } from '../interfaces/gateway-event.interface';
import type { RoomSyncPayload } from '@contracts/room';
import type { HandUpdatedPayload, RevealAgariPayload } from '@contracts/game';
import type { SeatId } from '../../types/identity.types';

type PlayerResolutionSource = {
  findPlayerByActorId: (actorId: string) => DomainPlayer | null;
  findPlayerBySocketId: (socketId: string) => DomainPlayer | null;
};

type TransportPlayerSource = PlayerResolutionSource & {
  getTransportPlayers?: (
    players?: DomainPlayer[],
    roomPlayers?: RoomPlayer[],
  ) => TransportPlayer[];
  getPlayerConnectionState?: (
    seatId: SeatId,
  ) => Partial<PlayerConnectionMetadata> | null;
};

export function resolvePlayerByActorId(
  source: PlayerResolutionSource,
  actorId: string,
): DomainPlayer | null {
  return source.findPlayerByActorId(actorId);
}

export function resolvePlayerBySocketId(
  source: PlayerResolutionSource,
  socketId: string,
): DomainPlayer | null {
  return source.findPlayerBySocketId(socketId);
}

export function resolveTransportPlayers(
  source: TransportPlayerSource,
  players: DomainPlayer[],
  options?: {
    roomPlayers?: RoomPlayer[];
  },
): TransportPlayer[] {
  return typeof source.getTransportPlayers === 'function'
    ? source.getTransportPlayers(players, options?.roomPlayers)
    : toTransportPlayers(players, {
        getConnectionState: (seatId) =>
          source.getPlayerConnectionState?.(seatId),
        roomPlayers: options?.roomPlayers,
      });
}

/**
 * 席に座っている人それぞれに、その人の手札だけを送るイベントを作る。
 * 宛先は送る時点で席に結びついている userId で決めるので、COM の席と
 * 未ログインの接続には送らない。delayMs は一緒に送る公開イベントと同じにする。
 */
export function buildOwnHandEvents(
  roomId: string,
  players: DomainPlayer[],
  transportPlayers: TransportPlayer[],
  options?: { delayMs?: number; seatIds?: SeatId[] },
): GatewayEvent<HandUpdatedPayload, 'hand-updated'>[] {
  const handsBySeatId = new Map(
    players.map((player) => [player.seatId, player.hand]),
  );
  return transportPlayers.flatMap((player) => {
    const hand = handsBySeatId.get(player.seatId);
    if (
      player.isCOM ||
      !player.userId ||
      !hand ||
      (options?.seatIds && !options.seatIds.includes(player.seatId))
    ) {
      return [];
    }
    return [
      {
        scope: 'user',
        userId: player.userId,
        roomId,
        event: 'hand-updated',
        payload: { roomId, seatId: player.seatId, hand: [...hand] },
        ...(options?.delayMs !== undefined ? { delayMs: options.delayMs } : {}),
      },
    ];
  });
}

/**
 * この関数は宛先を socketId でなく席の userId にする。遅らせて送る間に
 * 宣言者が再接続しても、新しい接続にネグリの選択依頼が届く。
 */
export function buildRevealAgariEvents(
  roomId: string,
  winner: TransportPlayer | undefined,
  agari: string,
  options?: { delayMs?: number },
): GatewayEvent<RevealAgariPayload, 'reveal-agari'>[] {
  if (!winner || winner.isCOM || !winner.userId) {
    return [];
  }
  return [
    {
      scope: 'user',
      userId: winner.userId,
      roomId,
      event: 'reveal-agari',
      payload: {
        roomId,
        agari,
        message: 'Select a card from your hand as Negri',
        seatId: winner.seatId,
      },
      ...(options?.delayMs !== undefined ? { delayMs: options.delayMs } : {}),
    },
  ];
}

export function resolveRoomTransportPlayers(
  source: TransportPlayerSource,
  room: Pick<Room, 'status' | 'players'>,
  options?: {
    statePlayers?: DomainPlayer[];
  },
): TransportPlayer[] {
  const fallbackPlayers = allowsRoomAction(room, 'edit-lobby')
    ? room.players.map((player) => toDomainPlayer(player))
    : options?.statePlayers && options.statePlayers.length > 0
      ? options.statePlayers
      : room.players
          .filter((player) => !player.isCOM)
          .map((player) => toDomainPlayer(player));

  return resolveTransportPlayers(source, fallbackPlayers, {
    roomPlayers: room.players,
  });
}

function buildRoomSyncEvent(
  room: Room,
  transportPlayers: TransportPlayer[],
): GatewayEvent {
  const payload: RoomSyncPayload = {
    room: toRoomContract(room, { players: transportPlayers }),
    players: transportPlayers,
  };

  return {
    scope: 'room',
    roomId: room.id,
    event: 'room-sync',
    payload,
  };
}

export function buildPlayerSyncEvents(
  source: TransportPlayerSource,
  roomId: string,
  players: DomainPlayer[],
  options?: {
    room?: Room | null;
    roomPlayers?: RoomPlayer[];
  },
): GatewayEvent[] {
  const transportPlayers = resolveTransportPlayers(source, players, {
    roomPlayers: options?.room?.players ?? options?.roomPlayers,
  });
  const publicEvent: GatewayEvent = options?.room
    ? buildRoomSyncEvent(options.room, transportPlayers)
    : {
        scope: 'room',
        roomId,
        event: 'update-players',
        payload: transportPlayers,
      };
  return [
    publicEvent,
    ...buildOwnHandEvents(roomId, players, transportPlayers),
  ];
}
