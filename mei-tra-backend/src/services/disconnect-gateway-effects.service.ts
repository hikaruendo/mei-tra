import { allowsRoomAction } from '../domain/room-lifecycle';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { GatewayEvent } from '../use-cases/interfaces/gateway-event.interface';
import { DomainPlayer, GamePhase } from '../types/game.types';
import { Room } from '../types/room.types';
import { IRoomService } from './interfaces/room-service.interface';
import { RoomUpdateGatewayEffectsService } from './room-update-gateway-effects.service';
import { RoomMembershipService } from './room-membership.service';
import { ActiveRoomMembership } from '../types/room-membership.types';
import { asSeatId } from '../types/identity.types';
import type { SeatId } from '../types/identity.types';
import { toBlowUpdatedPayload } from '../adapters/game-contract-adapters';

export type DisconnectTimeoutMode = 'convert-to-com' | 'remove-player';

export interface DisconnectPreparation {
  seatId: SeatId;
  playerName: string;
  roomGameState: Awaited<ReturnType<IRoomService['getRoomGameState']>>;
  timeoutMode: DisconnectTimeoutMode;
  membership: ActiveRoomMembership | null;
  events: GatewayEvent[];
}

@Injectable()
export class DisconnectGatewayEffectsService {
  private readonly logger = new Logger(DisconnectGatewayEffectsService.name);

  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
    private readonly roomUpdateGatewayEffectsService: RoomUpdateGatewayEffectsService,
    private readonly roomMembershipService: RoomMembershipService,
  ) {}

  async prepareDisconnect(params: {
    roomId: string;
    socketId: string;
    displayName?: string;
  }): Promise<DisconnectPreparation | null> {
    const { roomId, socketId, displayName } = params;
    const room = await this.roomService.getRoom(roomId);
    if (!room) {
      return null;
    }
    const roomGameState = await this.roomService.getRoomGameState(roomId);
    const state = roomGameState.getState();
    const players = await this.sanitizePlayers(
      roomId,
      state.players,
      roomGameState,
    );
    const player = this.findPlayerForDisconnect(
      socketId,
      roomGameState,
      room,
      players,
    );

    if (!player) {
      return null;
    }

    const roomPlayer = room.players.find(
      (candidate) => candidate.seatId === player.seatId,
    );
    const initialConnectionState = roomGameState.getPlayerConnectionState(
      player.seatId,
    );
    if (
      initialConnectionState?.socketId &&
      initialConnectionState.socketId !== socketId
    ) {
      return null;
    }

    const userId = roomPlayer?.userId ?? initialConnectionState?.userId;
    const membership = userId
      ? await this.roomMembershipService.markDisconnected(userId, roomId)
      : null;
    if (userId && !membership) {
      return null;
    }

    const latestConnectionState = roomGameState.getPlayerConnectionState(
      player.seatId,
    );
    if (
      latestConnectionState?.socketId &&
      latestConnectionState.socketId !== socketId
    ) {
      return null;
    }

    roomGameState.applyPlayerConnectionState(player.seatId, {
      socketId: '',
    });

    const events = await this.buildImmediateEvents({
      roomId,
      player,
      playerName: displayName ?? player.name,
      userId,
      room,
      roomGameState,
    });

    return {
      seatId: player.seatId,
      playerName: displayName ?? player.name,
      roomGameState,
      timeoutMode: this.resolveTimeoutMode(state.gamePhase),
      membership,
      events,
    };
  }

  async buildTimeoutEvents(params: {
    roomId: string;
    seatId: SeatId;
    playerName: string;
    timeoutMode: DisconnectTimeoutMode;
    membership?: ActiveRoomMembership | null;
  }): Promise<GatewayEvent[]> {
    const { roomId, seatId, playerName, timeoutMode, membership } = params;
    const room = await this.roomService.getRoom(roomId);
    if (!room) {
      return [];
    }

    const timeoutMembership = membership
      ? await this.roomMembershipService.startDisconnectTimeout(
          membership.userId,
          roomId,
          membership.membershipVersion,
        )
      : null;
    if (membership && !timeoutMembership) {
      return [];
    }
    const timeoutMembershipMutation = timeoutMembership
      ? {
          type: 'complete-disconnect-timeout' as const,
          userId: timeoutMembership.userId,
          expectedVersion: timeoutMembership.membershipVersion,
          transitionId: timeoutMembership.transitionId,
        }
      : undefined;

    let succeeded = false;
    try {
      if (timeoutMode === 'remove-player') {
        const roomGameState = await this.roomService.getRoomGameState(roomId);
        if (roomGameState.getPlayerConnectionState(seatId)?.socketId) {
          return [];
        }

        succeeded = await this.roomService.leaveRoom(roomId, seatId, {
          releaseMembership: false,
          membershipMutation: timeoutMembershipMutation,
        });
        if (!succeeded) {
          return [];
        }

        const updatedRoom = await this.roomService.getRoom(roomId);
        if (!updatedRoom) {
          return [
            this.roomUpdateGatewayEffectsService.buildRoomsListEvent({
              rooms: await this.roomService.listRooms(),
              scope: 'all',
            }),
          ];
        }

        const updatedGameState =
          await this.roomService.getRoomGameState(roomId);
        return [
          ...(await this.roomUpdateGatewayEffectsService.buildRoomEvents({
            room: updatedRoom,
            statePlayers: updatedGameState.getState().players,
            scope: 'room',
            roomId,
          })),
          this.roomUpdateGatewayEffectsService.buildRoomsListEvent({
            rooms: await this.roomService.listRooms(),
            scope: 'all',
          }),
        ];
      }

      if (!allowsRoomAction(room, 'run-game')) {
        return [];
      }

      succeeded = await this.roomService.convertPlayerToCOM(roomId, seatId, {
        requireDisconnected: true,
        releaseMembership: false,
        membershipMutation: timeoutMembershipMutation,
      });
      if (!succeeded) {
        return [];
      }

      const updatedRoom = await this.roomService.getRoom(roomId);
      const roomGameState = await this.roomService.getRoomGameState(roomId);

      const roomEvents = updatedRoom
        ? await this.roomUpdateGatewayEffectsService.buildRoomEvents({
            room: updatedRoom,
            statePlayers: roomGameState.getState().players,
            scope: 'room',
            roomId,
          })
        : [];
      const blowState = roomGameState.getState().blowState;

      return [
        {
          scope: 'room',
          roomId,
          event: 'player-converted-to-com',
          payload: {
            seatId,
            playerName,
            message: 'Player disconnected for too long - converted to COM',
          },
        },
        ...roomEvents,
        {
          scope: 'room',
          roomId,
          event: 'blow-updated',
          payload: toBlowUpdatedPayload(blowState),
        },
        this.roomUpdateGatewayEffectsService.buildRoomsListEvent({
          rooms: await this.roomService.listRooms(),
          scope: 'all',
        }),
      ];
    } finally {
      if (timeoutMembership && !succeeded) {
        await this.roomMembershipService.finishDisconnectTimeout(
          timeoutMembership,
          false,
        );
      }
    }
  }

  private async sanitizePlayers(
    roomId: string,
    rawPlayers: unknown,
    roomGameState: Awaited<ReturnType<IRoomService['getRoomGameState']>>,
  ): Promise<DomainPlayer[]> {
    const safePlayers = Array.isArray(rawPlayers)
      ? rawPlayers.filter((player): player is DomainPlayer => Boolean(player))
      : [];

    if (Array.isArray(rawPlayers) && safePlayers.length !== rawPlayers.length) {
      this.logger.warn(
        `Dropping malformed players from room ${roomId} during disconnect cleanup`,
      );
      roomGameState.getState().players = safePlayers;
      await roomGameState.saveState();
    }

    return safePlayers;
  }

  private findPlayerForDisconnect(
    socketId: string,
    roomGameState: Awaited<ReturnType<IRoomService['getRoomGameState']>>,
    room: Room | null,
    players: DomainPlayer[],
  ): DomainPlayer | null {
    const disconnectedSessionUser =
      roomGameState.findSessionUserBySocketId(socketId);
    if (disconnectedSessionUser) {
      return (
        players.find(
          (candidate) => candidate.seatId === disconnectedSessionUser.seatId,
        ) ?? null
      );
    }

    const roomPlayer = room?.players.find(
      (candidate) => candidate.socketId === socketId,
    );
    if (!roomPlayer) {
      return null;
    }

    return (
      players.find((candidate) => candidate.seatId === roomPlayer.seatId) ??
      null
    );
  }

  private async buildImmediateEvents(params: {
    roomId: string;
    player: DomainPlayer;
    playerName: string;
    userId: string | undefined;
    room: Room | null;
    roomGameState: Awaited<ReturnType<IRoomService['getRoomGameState']>>;
  }): Promise<GatewayEvent[]> {
    const { roomId, player, playerName, userId, roomGameState } = params;
    let room = params.room;
    const events: GatewayEvent[] = [];

    const wasHost = room?.hostSeatId === player.seatId;
    if (wasHost) {
      const updated = await this.roomService.updatePlayerInRoom(
        roomId,
        player.seatId,
        { socketId: '' },
      );
      if (updated) {
        room = await this.roomService.getRoom(roomId);
        if (room) {
          events.push(
            ...(await this.roomUpdateGatewayEffectsService.buildRoomEvents({
              room,
              statePlayers: roomGameState.getState().players,
              scope: 'room',
              roomId,
            })),
          );
        }
      }
    }

    // The lobby shows whose seats are waiting for a disconnected player.
    if (wasHost || (room && allowsRoomAction(room, 'run-game'))) {
      events.push(...(await this.buildLobbyRefreshEvents()));
    }

    events.push(
      ...this.buildDisconnectRoomSyncEvents({
        roomId,
        player,
        playerName,
        userId,
        room,
        roomGameState,
      }),
    );

    return events;
  }

  /** A stale lobby must not stop the seat's timeout from being scheduled. */
  private async buildLobbyRefreshEvents(): Promise<GatewayEvent[]> {
    try {
      return [
        this.roomUpdateGatewayEffectsService.buildRoomsListEvent({
          rooms: await this.roomService.listRooms(),
          scope: 'all',
        }),
      ];
    } catch (error) {
      this.logger.warn(
        `Failed to refresh the room list after a disconnect: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }

  private buildDisconnectRoomSyncEvents(params: {
    roomId: string;
    player: DomainPlayer;
    playerName: string;
    userId: string | undefined;
    room: Room | null;
    roomGameState: Awaited<ReturnType<IRoomService['getRoomGameState']>>;
  }): GatewayEvent[] {
    const { roomId, player, playerName, userId, room, roomGameState } = params;

    // 切れた本人が先につなぎ直していると、自分の切断の知らせを受け取り、
    // player-left を自分の退出と読んで部屋を閉じてしまう。
    return [
      {
        scope: 'room',
        roomId,
        excludeUserId: userId,
        event: 'player-left',
        payload: {
          seatId: asSeatId(player.seatId),
          roomId,
        },
      },
      {
        scope: 'room',
        roomId,
        excludeUserId: userId,
        event: 'player-disconnected',
        payload: {
          seatId: asSeatId(player.seatId),
          playerName,
          roomId,
        },
      },
      {
        ...this.roomUpdateGatewayEffectsService.buildPlayersEvent({
          players: roomGameState.getTransportPlayers(
            roomGameState.getState().players,
            room?.players,
          ),
          scope: 'room',
          roomId,
        }),
      },
    ];
  }

  private resolveTimeoutMode(gamePhase: GamePhase): DisconnectTimeoutMode {
    return gamePhase === 'play' ||
      gamePhase === 'blow' ||
      gamePhase === 'round-end'
      ? 'convert-to-com'
      : 'remove-player';
  }
}
