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
 * 部屋へ送る席の一覧と、席に座っている人それぞれへの自分の手札のイベントを一緒に作る。
 * 手札のイベントは、作った時点で席に結びついている userId 宛てにする。COM の席と
 * userId の無い席には作らない。seatIds を渡すと、その席の分だけ作る。
 */
export function resolvePlayersWithOwnHands(
  source: TransportPlayerSource,
  roomId: string,
  players: DomainPlayer[],
  options?: { roomPlayers?: RoomPlayer[]; seatIds?: SeatId[] },
): {
  transportPlayers: TransportPlayer[];
  ownHandEvents: GatewayEvent<HandUpdatedPayload, 'hand-updated'>[];
} {
  const transportPlayers = resolveTransportPlayers(source, players, {
    roomPlayers: options?.roomPlayers,
  });
  const handsBySeatId = new Map(
    players.map((player) => [player.seatId, player.hand]),
  );
  const ownHandEvents = transportPlayers.flatMap((player) => {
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
        scope: 'user' as const,
        userId: player.userId,
        roomId,
        event: 'hand-updated' as const,
        payload: { roomId, seatId: player.seatId, hand: [...hand] },
      },
    ];
  });
  return { transportPlayers, ownHandEvents };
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
    /** false のときは手札が変わっていないので、hand-updated を作らない。 */
    handsChanged?: boolean;
  },
): GatewayEvent[] {
  const { transportPlayers, ownHandEvents } = resolvePlayersWithOwnHands(
    source,
    roomId,
    players,
    { roomPlayers: options?.room?.players ?? options?.roomPlayers },
  );
  const publicEvent: GatewayEvent = options?.room
    ? buildRoomSyncEvent(options.room, transportPlayers)
    : {
        scope: 'room',
        roomId,
        event: 'update-players',
        payload: transportPlayers,
      };
  return options?.handsChanged === false
    ? [publicEvent]
    : [publicEvent, ...ownHandEvents];
}
