import { canShowAgari } from './adapters/agari-visibility';
import { allowsRoomAction } from './domain/room-lifecycle';
import {
  WebSocketGateway,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketServer,
} from '@nestjs/websockets';
import { Inject, Logger, Optional } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import type {
  HandUpdatedPayload,
  PlayCardPayload,
  RequestAgariPayload,
  RevealAgariPayload,
  SyncGameStatePayload,
  ReportChomboPayload,
  DevChomboScenarioPayload,
} from '@contracts/game';
import type {
  UpdateComPersonalityPayload,
  UpdateTeamNamesPayload,
} from '@contracts/room';
import type {
  ChangePlayerTeamPayload,
  CreateRoomPayload,
  LeaveRoomPayload,
  ModeratePlayerPayload,
  RevealBrokenHandPayload,
  RoomActionPayload,
  RoomOptionsPayload,
} from '@contracts/socket';
import { availableComStrengths } from './domain/com/com-strength';
import { IGameStateService } from './services/interfaces/game-state-service.interface';
import { IRoomService } from './services/interfaces/room-service.interface';
import { TrumpType } from './types/game.types';
import { ConnectedSocket, MessageBody } from '@nestjs/websockets';
import { AuthService } from './auth/auth.service';
import { AuthenticatedUser } from './types/user.types';
import { IJoinRoomUseCase } from './use-cases/interfaces/join-room.use-case.interface';
import { ICreateRoomUseCase } from './use-cases/interfaces/create-room.use-case.interface';
import { ILeaveRoomUseCase } from './use-cases/interfaces/leave-room.use-case.interface';
import { IStartGameUseCase } from './use-cases/interfaces/start-game.use-case.interface';
import { ITogglePlayerReadyUseCase } from './use-cases/interfaces/toggle-player-ready.use-case.interface';
import { IChangePlayerTeamUseCase } from './use-cases/interfaces/change-player-team.use-case.interface';
import { IFillWithComUseCase } from './use-cases/interfaces/fill-with-com.use-case.interface';
import { GatewayEvent } from './use-cases/interfaces/gateway-event.interface';
import { IDeclareBlowUseCase } from './use-cases/interfaces/declare-blow.use-case.interface';
import { IPassBlowUseCase } from './use-cases/interfaces/pass-blow.use-case.interface';
import { ISelectNegriUseCase } from './use-cases/interfaces/select-negri.use-case.interface';
import { IReportChomboUseCase } from './use-cases/interfaces/report-chombo.use-case.interface';
import { IDeclareOpenUseCase } from './use-cases/interfaces/declare-open.use-case.interface';
import { IDevChomboScenarioUseCase } from './use-cases/interfaces/dev-chombo-scenario.use-case.interface';
import {
  CompleteFieldTrigger,
  IPlayCardUseCase,
} from './use-cases/interfaces/play-card.use-case.interface';
import { ISelectBaseSuitUseCase } from './use-cases/interfaces/select-base-suit.use-case.interface';
import { IRevealBrokenHandUseCase } from './use-cases/interfaces/reveal-broken-hand.use-case.interface';
import { CompleteFieldResponse } from './use-cases/interfaces/complete-field.use-case.interface';
import { IProcessGameOverUseCase } from './use-cases/interfaces/process-game-over.use-case.interface';
import { IUpdateAuthUseCase } from './use-cases/interfaces/update-auth.use-case.interface';
import { IWatchRoomUseCase } from './use-cases/interfaces/watch-room.use-case.interface';
import { IActivityTrackerService } from './services/interfaces/activity-tracker-service.interface';
import { createSocketCorsOriginHandler } from './config/frontend-origins';
import { JoinRoomGatewayEffectsService } from './services/join-room-gateway-effects.service';
import { DisconnectGatewayEffectsService } from './services/disconnect-gateway-effects.service';
import { RoomUpdateGatewayEffectsService } from './services/room-update-gateway-effects.service';
import { StartGameGatewayEffectsService } from './services/start-game-gateway-effects.service';
import { SpectatorGatewayEffectsService } from './services/spectator-gateway-effects.service';
import { TurnMonitorService } from './services/turn-monitor.service';
import { ReconnectionUseCase } from './use-cases/reconnection.use-case';
import { ModeratePlayerUseCase } from './use-cases/moderate-player.use-case';
import { PrepareRematchUseCase } from './use-cases/prepare-rematch.use-case';
import { ShuffleTeamsUseCase } from './use-cases/shuffle-teams.use-case';
import { UpdateComPersonalityUseCase } from './use-cases/update-com-personality.use-case';
import { UpdateTeamNamesUseCase } from './use-cases/update-team-names.use-case';
import { ConfirmRoundResultsUseCase } from './use-cases/confirm-round-results.use-case';
import { Room } from './types/room.types';
import { toRoomContract, toRoomContracts } from './adapters/room-adapters';
import {
  flaggedUserIdsIn,
  hasBrokenFlags,
  hideOthersBrokenFlags,
} from './adapters/broken-flag-visibility';
import {
  ComAutoPlayRecoveryHandlers,
  ComAutoPlayRecoveryService,
} from './services/com-autoplay-recovery.service';
import { ConnectionGatewayEffectsService } from './services/connection-gateway-effects.service';
import { AccountActionGateService } from './services/account-action-gate.service';
import { RoomGameActionQueueService } from './services/room-game-action-queue.service';
import { asSeatId } from './types/identity.types';
import {
  CLIENT_OUTDATED_MESSAGE,
  isSupportedClientProtocol,
} from './socket/client-protocol';
import type { SeatId } from './types/identity.types';

const DISCONNECT_TO_COM_TIMEOUT_MS = 2 * 60 * 1000;

export const userRoomName = (userId: string): string => `user:${userId}`;

@WebSocketGateway({
  cors: {
    origin: createSocketCorsOriginHandler(),
    credentials: true,
  },
  transports: ['websocket', 'polling'],
  allowEIO3: true,
  pingTimeout: 60000,
  pingInterval: 25000,
})
export class GameGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(GameGateway.name);
  private playerRooms: Map<string, string> = new Map(); // socketId -> roomId
  private readonly delayedRoomEvents = new Map<string, Set<NodeJS.Timeout>>();
  private readonly comAutoPlayRecoveryHandlers: ComAutoPlayRecoveryHandlers = {
    dispatchEvents: (events) => this.dispatchEvents(events),
    processFieldCompletion: (roomId, response) =>
      this.processFieldCompletionResult(roomId, response),
  };

  constructor(
    @Inject('IGameStateService')
    private readonly gameState: IGameStateService,
    @Inject('IRoomService')
    private readonly roomService: IRoomService,
    @Inject('IJoinRoomUseCase')
    private readonly joinRoomUseCase: IJoinRoomUseCase,
    @Inject('ICreateRoomUseCase')
    private readonly createRoomUseCase: ICreateRoomUseCase,
    @Inject('ILeaveRoomUseCase')
    private readonly leaveRoomUseCase: ILeaveRoomUseCase,
    @Inject('IStartGameUseCase')
    private readonly startGameUseCase: IStartGameUseCase,
    @Inject('IDeclareBlowUseCase')
    private readonly declareBlowUseCase: IDeclareBlowUseCase,
    @Inject('IPassBlowUseCase')
    private readonly passBlowUseCase: IPassBlowUseCase,
    @Inject('ISelectNegriUseCase')
    private readonly selectNegriUseCase: ISelectNegriUseCase,
    @Inject('IPlayCardUseCase')
    private readonly playCardUseCase: IPlayCardUseCase,
    @Inject('IReportChomboUseCase')
    private readonly reportChomboUseCase: IReportChomboUseCase,
    @Inject('IDeclareOpenUseCase')
    private readonly declareOpenUseCase: IDeclareOpenUseCase,
    @Inject('ISelectBaseSuitUseCase')
    private readonly selectBaseSuitUseCase: ISelectBaseSuitUseCase,
    @Inject('IRevealBrokenHandUseCase')
    private readonly revealBrokenHandUseCase: IRevealBrokenHandUseCase,
    @Inject('IProcessGameOverUseCase')
    private readonly processGameOverUseCase: IProcessGameOverUseCase,
    @Inject('IUpdateAuthUseCase')
    private readonly updateAuthUseCase: IUpdateAuthUseCase,
    @Inject('ITogglePlayerReadyUseCase')
    private readonly togglePlayerReadyUseCase: ITogglePlayerReadyUseCase,
    @Inject('IChangePlayerTeamUseCase')
    private readonly changePlayerTeamUseCase: IChangePlayerTeamUseCase,
    @Inject('IFillWithComUseCase')
    private readonly fillWithComUseCase: IFillWithComUseCase,
    private readonly authService: AuthService,
    @Inject('IWatchRoomUseCase')
    private readonly watchRoomUseCase: IWatchRoomUseCase,
    @Inject('IActivityTrackerService')
    private readonly activityTracker: IActivityTrackerService,
    private readonly turnMonitorService: TurnMonitorService,
    private readonly comAutoPlayRecoveryService: ComAutoPlayRecoveryService,
    private readonly reconnectionUseCase: ReconnectionUseCase,
    private readonly moderatePlayerUseCase: ModeratePlayerUseCase,
    private readonly shuffleTeamsUseCase: ShuffleTeamsUseCase,
    private readonly updateTeamNamesUseCase: UpdateTeamNamesUseCase,
    private readonly updateComPersonalityUseCase: UpdateComPersonalityUseCase,
    private readonly confirmRoundResultsUseCase: ConfirmRoundResultsUseCase,
    private readonly joinRoomGatewayEffectsService: JoinRoomGatewayEffectsService,
    private readonly disconnectGatewayEffectsService: DisconnectGatewayEffectsService,
    private readonly roomUpdateGatewayEffectsService: RoomUpdateGatewayEffectsService,
    private readonly startGameGatewayEffectsService: StartGameGatewayEffectsService,
    private readonly spectatorGatewayEffectsService: SpectatorGatewayEffectsService,
    private readonly connectionGatewayEffectsService: ConnectionGatewayEffectsService,
    private readonly accountActionGateService: AccountActionGateService,
    private readonly roomGameActionQueueService: RoomGameActionQueueService,
    @Optional()
    @Inject('IDevChomboScenarioUseCase')
    private readonly devChomboScenarioUseCase?: IDevChomboScenarioUseCase,
    @Optional()
    private readonly prepareRematchUseCase?: PrepareRematchUseCase,
  ) {}

  afterInit(server: Server): void {
    server.use((socket, next) => {
      if (isSupportedClientProtocol(socket.handshake.auth)) {
        next();
        return;
      }
      next(new Error(CLIENT_OUTDATED_MESSAGE));
    });
  }

  /**
   * 認証済みユーザーまたはauth.nameから適切な名前を取得するヘルパーメソッド
   */
  private getPlayerName(
    authenticatedUser: AuthenticatedUser | null,
    auth: Record<string, unknown>,
  ): string | undefined {
    if (authenticatedUser) {
      const name =
        authenticatedUser.profile?.displayName || authenticatedUser.email;
      if (name) {
        return name;
      }
    }

    const authName = typeof auth.name === 'string' ? auth.name : undefined;
    return authName;
  }

  private getAuthenticatedUser(client: Socket): AuthenticatedUser | undefined {
    return (client.data as { user?: AuthenticatedUser }).user;
  }

  /**
   * 接続の認証ユーザーを入れ替え、本人の手札が届く user ルームも合わせて移る。
   * client.data.user を書くときは必ずここを通す。
   */
  private setAuthenticatedUser(client: Socket, user: AuthenticatedUser): void {
    const previousUserId = this.getAuthenticatedUser(client)?.id;
    (client.data as { user?: AuthenticatedUser }).user = user;
    if (previousUserId === user.id && client.rooms.has(userRoomName(user.id))) {
      return;
    }
    if (previousUserId && previousUserId !== user.id) {
      void client.leave(userRoomName(previousUserId));
    }
    void client.join(userRoomName(user.id));
  }

  private getActorId(client: Socket): string {
    return this.getAuthenticatedUser(client)?.id ?? client.id;
  }

  private async resolveClientRoomSeatId(
    roomId: string,
    client: Socket,
  ): Promise<SeatId> {
    const authenticatedUser = this.getAuthenticatedUser(client);
    if (!authenticatedUser) {
      throw new Error('Authenticated user is required to resolve a room seat');
    }

    const room = await this.roomService.getRoom(roomId);
    if (!room) {
      throw new Error(`Room not found while resolving player: ${roomId}`);
    }

    const roomPlayers = room.players.filter(
      (player) => !player.isCOM && player.userId === authenticatedUser.id,
    );
    if (roomPlayers.length !== 1) {
      throw new Error(
        `Authenticated room player is ambiguous or missing: room=${roomId} user=${authenticatedUser.id} matches=${roomPlayers.length}`,
      );
    }

    return roomPlayers[0].seatId;
  }

  private async rejectInactiveMutatingAction(
    client: Socket,
    action: string,
  ): Promise<boolean> {
    const gate = await this.accountActionGateService.ensureActiveSocketActor(
      client,
      action,
    );
    if (gate.allowed) {
      if (gate.authenticatedUser) {
        this.setAuthenticatedUser(client, gate.authenticatedUser);
      }
      return false;
    }

    const refusedUserId = this.getAuthenticatedUser(client)?.id;
    if (refusedUserId) {
      void client.leave(userRoomName(refusedUserId));
    }
    const errorMessage = gate.errorMessage ?? 'Authentication required';
    client.emit('error-message', errorMessage);
    client.emit('auth-error', errorMessage);
    return true;
  }

  private normalizeGatewayPayload(event: GatewayEvent): unknown {
    if (event.event === 'rooms-list' && Array.isArray(event.payload)) {
      return toRoomContracts(event.payload as Room[]);
    }

    return event.payload;
  }

  private emitRoomsListToAll(rooms: Room[]): void {
    this.server.emit(
      'rooms-list',
      this.roomUpdateGatewayEffectsService.buildRoomsListView(rooms),
    );
  }

  private emitRoomsListToSocket(client: Socket, rooms: Room[]): void {
    client.emit(
      'rooms-list',
      this.roomUpdateGatewayEffectsService.buildRoomsListView(rooms),
    );
  }

  private queueSpectatorSnapshot(roomId: string): void {
    this.spectatorGatewayEffectsService.queueSnapshot(this.server, roomId, () =>
      this.watchRoomUseCase.buildSnapshot(roomId),
    );
  }

  /**
   * A roster says who holds a broken hand or four jacks, and an event can carry
   * its own copy for one person (a face-down Negri). Only that person may know,
   * so their sockets in this room get their copy and everyone else gets one
   * with it hidden.
   */
  private emitToRoom(
    roomId: string,
    eventName: string,
    payload: unknown,
    {
      excludeSocketId,
      excludeUserId,
      ownCopy: eventCopy,
    }: Pick<GatewayEvent, 'excludeSocketId' | 'excludeUserId' | 'ownCopy'> = {},
  ): void {
    const ownerIds = new Set([
      ...flaggedUserIdsIn(payload),
      ...(eventCopy ? [eventCopy.userId] : []),
    ]);
    if (excludeUserId) ownerIds.delete(excludeUserId);
    const ownCopies = new Map<string, unknown>();
    if (ownerIds.size > 0) {
      const { rooms } = this.server.sockets.adapter;
      for (const userId of ownerIds) {
        const ownCopy = hideOthersBrokenFlags(
          userId === eventCopy?.userId ? eventCopy.payload : payload,
          userId,
        );
        for (const socketId of rooms.get(userRoomName(userId)) ?? []) {
          if (
            socketId !== excludeSocketId &&
            rooms.get(roomId)?.has(socketId)
          ) {
            ownCopies.set(socketId, ownCopy);
          }
        }
      }
    }

    const excluded = [
      ...(excludeSocketId ? [excludeSocketId] : []),
      ...(excludeUserId ? [userRoomName(excludeUserId)] : []),
      ...ownCopies.keys(),
    ];
    const roomEmitter = this.server.to(roomId);
    (excluded.length > 0 ? roomEmitter.except(excluded) : roomEmitter).emit(
      eventName,
      hideOthersBrokenFlags(payload),
    );
    ownCopies.forEach((ownCopy, socketId) => {
      this.server.to(socketId).emit(eventName, ownCopy);
    });
  }

  private toSocketView(payload: unknown, event: GatewayEvent): unknown {
    // game-state is already built for the seat it is sent to.
    if (event.event === 'game-state' || !hasBrokenFlags(payload)) {
      return payload;
    }
    const socket = event.socketId
      ? this.server.sockets.sockets.get(event.socketId)
      : undefined;
    return hideOthersBrokenFlags(
      payload,
      socket ? this.getAuthenticatedUser(socket)?.id : undefined,
    );
  }

  private dispatchEvents(events?: GatewayEvent[]) {
    if (!events) {
      return;
    }

    events.forEach((event) => {
      if (
        event.scope === 'room' &&
        event.roomId &&
        (event.event === 'game-started' || event.event === 'game-over')
      ) {
        for (const timer of this.delayedRoomEvents.get(event.roomId) ?? []) {
          clearTimeout(timer);
        }
        this.delayedRoomEvents.delete(event.roomId);
      }
      const payload = this.normalizeGatewayPayload(event);
      const emit = () => {
        switch (event.scope) {
          case 'room':
            if (event.roomId) {
              this.emitToRoom(event.roomId, event.event, payload, event);
              if (
                event.event === 'update-turn' &&
                typeof event.payload === 'string'
              ) {
                void this.startTurnAckMonitor(
                  event.roomId,
                  asSeatId(event.payload),
                );
              }
              this.queueSpectatorSnapshot(event.roomId);
            }
            break;
          case 'socket':
            if (event.socketId) {
              this.server
                .to(event.socketId)
                .emit(event.event, this.toSocketView(payload, event));
            }
            break;
          case 'user':
            if (event.userId) {
              this.server
                .to(userRoomName(event.userId))
                .emit(event.event, payload);
            }
            break;
          case 'all':
            this.server.emit(event.event, payload);
            break;
        }
      };

      if (event.delayMs && event.delayMs > 0) {
        const timer = setTimeout(() => {
          if (event.roomId) {
            const pending = this.delayedRoomEvents.get(event.roomId);
            pending?.delete(timer);
            if (pending?.size === 0)
              this.delayedRoomEvents.delete(event.roomId);
          }
          void this.emitUnlessStale(event, emit);
        }, event.delayMs);
        if (event.roomId) {
          const pending =
            this.delayedRoomEvents.get(event.roomId) ??
            new Set<NodeJS.Timeout>();
          pending.add(timer);
          this.delayedRoomEvents.set(event.roomId, pending);
        }
      } else {
        emit();
      }
    });
  }

  /**
   * A delayed `update-turn` carries a seat frozen at build time. If the turn
   * already advanced (e.g. the first blower acted before the game-start
   * reveal delay elapsed), rebroadcasting the stale seat would roll every
   * client's turn back and point the ack monitor at the wrong player, so the
   * event is dropped — the action that advanced the turn already emitted the
   * fresh one.
   *
   * A delayed `hand-updated` or `reveal-agari` is addressed to the user who
   * held the seat at build time. If the seat changed hands in the meantime
   * (COM takeover, removal), the former owner must not get the hand or the
   * Negri prompt, so it is dropped.
   */
  private async emitUnlessStale(
    event: GatewayEvent,
    emit: () => void,
  ): Promise<void> {
    if (
      event.event === 'update-turn' &&
      event.scope === 'room' &&
      event.roomId &&
      typeof event.payload === 'string'
    ) {
      try {
        const roomGameState = await this.roomService.getRoomGameState(
          event.roomId,
        );
        const currentSeatId = roomGameState.getState().currentSeatId ?? null;
        if (currentSeatId !== event.payload) {
          return;
        }
      } catch {
        // Room is gone; nothing to emit to.
        return;
      }
    }

    if (
      (event.event === 'hand-updated' || event.event === 'reveal-agari') &&
      event.scope === 'user' &&
      event.roomId
    ) {
      try {
        const { seatId } = event.payload as
          | HandUpdatedPayload
          | RevealAgariPayload;
        const roomGameState = await this.roomService.getRoomGameState(
          event.roomId,
        );
        const room = await this.roomService.getRoom(event.roomId);
        const owner = roomGameState
          .getTransportPlayers(undefined, room?.players)
          .find((player) => player.seatId === seatId);
        if (!owner || owner.isCOM || owner.userId !== event.userId) {
          return;
        }
      } catch {
        return;
      }
    }

    emit();
  }

  private clearTurnAckMonitor(roomId: string): void {
    this.turnMonitorService.clearMonitor(roomId);
  }

  private async forceReplacePlayerWithCOM(
    roomId: string,
    seatId: SeatId,
    message: string,
  ): Promise<boolean> {
    const roomGameState = await this.roomService.getRoomGameState(roomId);
    const room = await this.roomService.getRoom(roomId);
    const targetPlayer = room?.players.find(
      (player) => player.seatId === seatId,
    );
    const targetSocketId =
      roomGameState.getPlayerConnectionState(seatId)?.socketId;
    const targetSocket = targetSocketId
      ? this.server.sockets.sockets.get(targetSocketId)
      : undefined;

    if (targetSocket) {
      await targetSocket.leave(roomId);
      this.playerRooms.delete(targetSocket.id);
      targetSocket.emit('error-message', message);
      targetSocket.emit('back-to-lobby');
    }

    const converted = await this.roomService.convertPlayerToCOM(roomId, seatId);
    if (!converted) {
      return false;
    }

    const updatedRoom = await this.roomService.getRoom(roomId);
    this.server.to(roomId).emit('player-converted-to-com', {
      seatId,
      playerName: targetPlayer?.name ?? seatId,
      message,
    });
    const updatedField =
      roomGameState.getState().playState?.currentField ?? null;
    if (updatedField) {
      this.server.to(roomId).emit('field-updated', updatedField);
    }
    this.queueSpectatorSnapshot(roomId);
    if (updatedRoom) {
      this.dispatchEvents(
        await this.roomUpdateGatewayEffectsService.buildRoomEvents({
          room: updatedRoom,
          scope: 'room',
          roomId,
        }),
      );
    }
    this.emitRoomsListToAll(await this.roomService.listRooms());
    this.triggerComAutoPlayIfNeeded(roomId);
    return true;
  }

  private async startTurnAckMonitor(
    roomId: string,
    seatId: SeatId,
  ): Promise<void> {
    await this.turnMonitorService.startMonitor(
      roomId,
      seatId,
      this.server,
      async (monitoredRoomId, monitoredSeatId) => {
        await this.roomGameActionQueueService.run(monitoredRoomId, () =>
          this.forceReplacePlayerWithCOM(
            monitoredRoomId,
            monitoredSeatId,
            'Player became unresponsive during their turn - converted to COM',
          ),
        );
      },
    );
  }

  private isPlayerIdle(roomId: string, seatId: SeatId): boolean {
    return this.turnMonitorService.isPlayerIdle(roomId, seatId);
  }

  private finalizeBrokenHandAfterDelay(
    followUp: { roomId: string; seatId: SeatId },
    delayMs: number,
  ): void {
    setTimeout(() => {
      void this.roomGameActionQueueService
        .run(followUp.roomId, () =>
          this.revealBrokenHandUseCase.finalize(followUp),
        )
        .then((completion) => {
          if (!completion.success) {
            console.error(
              'Failed to finalize broken hand sequence:',
              completion.error,
            );
            return;
          }

          this.dispatchEvents(completion.events);
          this.triggerComAutoPlayIfNeeded(followUp.roomId);
        })
        .catch((error) =>
          console.error('Error finalizing broken hand sequence:', error),
        );
    }, delayMs);
  }

  private async processFieldCompletionResult(
    roomId: string,
    response: CompleteFieldResponse,
  ) {
    if (!response.success) {
      this.logger.warn(
        `Field completion failed for room ${roomId}: ${response.error}`,
      );
      return;
    }

    if (response.roundStoppedEarly) {
      this.comAutoPlayRecoveryService.clearRoom(roomId);
    }

    if (response.events?.some((event) => event.event === 'round-results')) {
      this.clearTurnAckMonitor(roomId);
      this.comAutoPlayRecoveryService.clearRoom(roomId);
    }

    if (response.gameOver) {
      // Clear old-match work before publishing a result that permits rematch.
      this.clearTurnAckMonitor(roomId);
      this.comAutoPlayRecoveryService.clearRoom(roomId);
      try {
        await this.processGameOverUseCase.execute({
          roomId,
          winningTeam: response.gameOver.winningTeam,
          teamScores: response.gameOver.teamScores,
          resetDelayMs: response.gameOver.resetDelayMs,
        });
      } catch (error) {
        this.logger.error('Failed to process completed game statistics', error);
      }
      try {
        // Keep seated users connected so the host can start another match.
        const room = await this.roomService.getRoom(roomId);
        if (room) {
          this.dispatchEvents(
            await this.roomUpdateGatewayEffectsService.buildRoomEvents({
              room,
              scope: 'room',
              roomId,
            }),
          );
        }
        this.emitRoomsListToAll(await this.roomService.listRooms());
      } catch (error) {
        this.logger.error('Failed to publish finished room projection', error);
      }
    }
    this.dispatchEvents(response.events);
    this.dispatchEvents(response.delayedEvents);
  }

  private triggerComAutoPlayIfNeeded(roomId: string): void {
    this.comAutoPlayRecoveryService.trigger(
      roomId,
      this.comAutoPlayRecoveryHandlers,
    );
  }

  /**
   * Holds COM back until the room's delayed events have gone out, so it never
   * acts while clients are still showing the animation those delays reserve.
   */
  private triggerComAutoPlayAfterEvents(
    roomId: string,
    events: GatewayEvent[],
  ): void {
    const maxDelay = events.reduce(
      (longest, event) => Math.max(longest, event.delayMs ?? 0),
      0,
    );

    if (maxDelay <= 0) {
      this.triggerComAutoPlayIfNeeded(roomId);
      return;
    }

    this.comAutoPlayRecoveryService.triggerAfterDelay(
      roomId,
      this.comAutoPlayRecoveryHandlers,
      maxDelay + 100,
    );
  }

  private scheduleFieldCompletion(trigger: CompleteFieldTrigger): void {
    this.comAutoPlayRecoveryService.scheduleFieldCompletion(
      trigger,
      this.comAutoPlayRecoveryHandlers,
    );
  }

  private async restoreRoomSession(params: {
    client: Socket;
    roomId: string;
    authenticatedUser: AuthenticatedUser;
  }): Promise<void> {
    const { client, roomId, authenticatedUser } = params;
    const previousControllerSocketId =
      await this.connectionGatewayEffectsService.findExistingControllerSocketId(
        {
          server: this.server,
          playerRooms: this.playerRooms,
          roomId,
          userId: authenticatedUser.id,
        },
      );
    const result = await this.roomGameActionQueueService.run(roomId, () =>
      this.reconnectionUseCase.execute({
        roomId,
        socketId: client.id,
        authenticatedUser,
      }),
    );

    if (!result.success) {
      await this.connectionGatewayEffectsService.sendBackToLobby({
        client,
        playerRooms: this.playerRooms,
        reason: result.reason,
        code: result.code,
        roomId,
      });
      return;
    }

    if (
      previousControllerSocketId &&
      previousControllerSocketId !== client.id
    ) {
      await this.connectionGatewayEffectsService.sendSocketBackToLobby({
        server: this.server,
        playerRooms: this.playerRooms,
        socketId: previousControllerSocketId,
        roomId,
      });
    }

    this.playerRooms.set(client.id, roomId);
    await client.join(roomId);

    if (result.mode === 'waiting-room') {
      const roomEntryEvents =
        await this.joinRoomGatewayEffectsService.buildRoomEntryEvents({
          clientId: client.id,
          room: result.room,
          selfPlayer: {
            seatId: result.selfSeatId,
            name: result.selfName,
            team: result.selfTeam,
          },
          isHost: result.isHost,
          roomStatus: result.room.status,
          roomsList: result.roomsList,
          roomsListScope: 'socket',
        });
      this.dispatchEvents(roomEntryEvents);
      return;
    }

    const activeReconnectEvents =
      await this.joinRoomGatewayEffectsService.buildActiveReconnectEvents({
        clientId: client.id,
        roomId,
        room: result.room,
        gameState: result.gameState,
        reconnectToken: result.reconnectToken,
      });
    this.dispatchEvents(activeReconnectEvents);
    if (allowsRoomAction(result.room, 'run-game')) {
      // Their seat no longer waits for them, so the lobby may stop offering it.
      this.emitRoomsListToAll(result.roomsList);
    }
    if (result.currentTurnSeatId) {
      void this.startTurnAckMonitor(roomId, result.currentTurnSeatId);
    }
    this.triggerComAutoPlayIfNeeded(roomId);
  }

  //-------Connection-------
  async handleConnection(client: Socket) {
    this.activityTracker.incrementConnections();

    const auth = client.handshake.auth || {};
    const roomId = typeof auth.roomId === 'string' ? auth.roomId : undefined;
    const supabaseToken =
      typeof auth.token === 'string' ? auth.token : undefined;

    // Authentication required
    let authenticatedUser: AuthenticatedUser | null = null;
    if (!supabaseToken) {
      console.warn('[Auth] No authentication token provided');
      client.emit('error', { message: 'Authentication required' });
      client.disconnect();
      return;
    }

    try {
      authenticatedUser =
        await this.authService.getUserFromSocketToken(supabaseToken);
      if (authenticatedUser) {
        this.setAuthenticatedUser(client, authenticatedUser);
      } else {
        console.warn('[Auth] Invalid authentication token');
        client.emit('error', { message: 'Invalid authentication token' });
        client.disconnect();
        return;
      }
    } catch (error) {
      console.warn(
        '[Auth] Failed to authenticate user with Supabase token:',
        error,
      );
      client.emit('error', { message: 'Authentication failed' });
      client.disconnect();
      return;
    }

    if (roomId && authenticatedUser) {
      await this.restoreRoomSession({ client, roomId, authenticatedUser });
      return;
    }

    // 新規認証済みプレイヤーとして追加
    const displayName =
      authenticatedUser.profile?.displayName ||
      authenticatedUser.email ||
      'User';
    const userId = authenticatedUser.id;

    const syncResult = this.gameState.upsertSessionUser({
      socketId: client.id,
      name: displayName,
      userId,
      isAuthenticated: true,
    });

    if (syncResult.created || syncResult.changed) {
      const users = this.gameState.getSessionUsers();
      this.server.emit('update-users', users);
    } else {
      this.server.emit('update-users', this.gameState.getSessionUsers());
    }
  }

  @SubscribeMessage('profile-updated')
  handleProfileUpdated(@ConnectedSocket() client: Socket): void {
    const authenticatedUser = this.getAuthenticatedUser(client);
    if (!authenticatedUser) {
      client.emit('error-message', 'Authentication required');
      return;
    }

    const payload = { userId: authenticatedUser.id };
    const roomId = this.playerRooms.get(client.id);

    if (roomId) {
      this.server.to(roomId).emit('profile-updated', payload);
      return;
    }

    this.server.emit('profile-updated', payload);
  }

  async handleDisconnect(client: Socket) {
    this.activityTracker.decrementConnections();

    if (await this.spectatorGatewayEffectsService.handleDisconnect(client)) {
      return;
    }

    const roomId = this.playerRooms.get(client.id);
    if (roomId) {
      this.playerRooms.delete(client.id);
      await client.leave(roomId);
      const authenticatedUser = this.getAuthenticatedUser(client);
      const preparation = await this.roomGameActionQueueService.run(
        roomId,
        () =>
          this.disconnectGatewayEffectsService.prepareDisconnect({
            roomId,
            socketId: client.id,
            displayName: authenticatedUser?.profile?.displayName,
          }),
      );

      if (!preparation) {
        return;
      }

      if (
        this.turnMonitorService.isMonitoringPlayer(roomId, preparation.seatId)
      ) {
        this.clearTurnAckMonitor(roomId);
      }

      this.dispatchEvents(preparation.events);

      const timeoutMs =
        preparation.timeoutMode === 'convert-to-com'
          ? DISCONNECT_TO_COM_TIMEOUT_MS
          : 10000;
      const timeout: NodeJS.Timeout = setTimeout(() => {
        void this.roomGameActionQueueService
          .run(roomId, () =>
            this.disconnectGatewayEffectsService.buildTimeoutEvents({
              roomId,
              seatId: preparation.seatId,
              playerName: preparation.playerName,
              timeoutMode: preparation.timeoutMode,
              membership: preparation.membership,
            }),
          )
          .then((events) => {
            this.dispatchEvents(events);
            if (
              events.some((event) => event.event === 'player-converted-to-com')
            ) {
              this.triggerComAutoPlayIfNeeded(roomId);
            }
          })
          .catch((error) => {
            console.error(
              '[Disconnect] Error processing disconnect timeout:',
              error,
            );
          });
      }, timeoutMs);

      preparation.roomGameState.setDisconnectTimeout(
        preparation.seatId,
        timeout,
      );
    }
  }
  //-------Connection-------

  //-------Room-------
  @SubscribeMessage('create-room')
  async handleCreateRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: CreateRoomPayload,
  ) {
    this.activityTracker.recordActivity();

    if (await this.rejectInactiveMutatingAction(client, 'create room')) {
      return { success: false, error: 'Authentication required' };
    }

    try {
      const auth = client.handshake.auth || {};

      // 認証済みユーザー情報を取得
      const authenticatedUser = this.getAuthenticatedUser(client);

      // 共通ヘルパーメソッドを使用して名前を取得
      const playerName = this.getPlayerName(authenticatedUser || null, auth);
      const result = await this.createRoomUseCase.execute({
        roomName: data.name,
        pointsToWin: data.pointsToWin,
        gameMode: data.gameMode,
        comStrength: data.comStrength,
        playerName,
        socketId: client.id,
        authenticatedUser,
      });

      if (!result.success || !result.data) {
        const errorMessage = result.errorMessage || 'Failed to create room';
        client.emit('error-message', errorMessage);
        return { success: false, error: errorMessage };
      }

      const { room: updatedRoom, hostPlayer, roomsList } = result.data;
      await this.spectatorGatewayEffectsService.leaveCurrentRoom(client);
      this.playerRooms.set(client.id, updatedRoom.id);
      await client.join(updatedRoom.id);
      const createRoomEvents =
        await this.joinRoomGatewayEffectsService.buildRoomEntryEvents({
          clientId: client.id,
          room: updatedRoom,
          selfPlayer: {
            seatId: asSeatId(hostPlayer.seatId),
            name: hostPlayer.name,
            team: hostPlayer.team,
          },
          isHost: true,
          roomStatus: updatedRoom.status,
          roomsList,
          roomsListScope: 'all',
        });
      this.dispatchEvents(createRoomEvents);

      return {
        success: true,
        room: (
          await this.roomUpdateGatewayEffectsService.buildRoomView(updatedRoom)
        ).room,
      };
    } catch (error) {
      console.error('Error in handleCreateRoom:', error);
      client.emit('error-message', 'Failed to create room');
      return { success: false, error: 'Internal server error' };
    }
  }

  @SubscribeMessage('join-room')
  async handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    this.activityTracker.recordActivity();

    if (await this.rejectInactiveMutatingAction(client, 'join room')) {
      return { success: false, error: 'Authentication required' };
    }

    try {
      const currentRoomId = this.playerRooms.get(client.id);
      const authenticatedUser = this.getAuthenticatedUser(client);
      const previousControllerSocketId = authenticatedUser
        ? await this.connectionGatewayEffectsService.findExistingControllerSocketId(
            {
              server: this.server,
              playerRooms: this.playerRooms,
              roomId: data.roomId,
              userId: authenticatedUser.id,
            },
          )
        : null;
      await this.spectatorGatewayEffectsService.leaveCurrentRoom(client);

      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.joinRoomUseCase.execute({
            socketId: client.id,
            targetRoomId: data.roomId,
            currentRoomId,
            authenticatedUser,
          }),
      );

      if (!result.success || !result.data) {
        const errorMessage = result.errorMessage ?? 'Failed to join room';
        client.emit('error-message', errorMessage);
        return { success: false, error: errorMessage };
      }

      const normalizedUser = result.normalizedUser;
      if (!normalizedUser) {
        const errorMessage = 'Authentication required to join room';
        client.emit('error-message', errorMessage);
        return { success: false, error: errorMessage };
      }

      if (
        previousControllerSocketId &&
        previousControllerSocketId !== client.id
      ) {
        await this.connectionGatewayEffectsService.sendSocketBackToLobby({
          server: this.server,
          playerRooms: this.playerRooms,
          socketId: previousControllerSocketId,
          roomId: data.roomId,
        });
      }

      if (currentRoomId && currentRoomId !== data.roomId) {
        await client.leave(currentRoomId);
      }

      this.playerRooms.set(client.id, data.roomId);
      // A watch-room sent just before can register while the join was waiting.
      await this.spectatorGatewayEffectsService.leaveCurrentRoom(client);
      await client.join(data.roomId);

      const joinEffects = await this.joinRoomGatewayEffectsService.buildEffects(
        {
          clientId: client.id,
          roomId: data.roomId,
          currentRoomId,
          normalizedUser,
          previousRoomNotification: result.previousRoomNotification,
          joinData: result.data,
        },
      );

      this.dispatchEvents(joinEffects.events);
      if (allowsRoomAction(joinEffects.room, 'run-game')) {
        this.triggerComAutoPlayIfNeeded(data.roomId);
      }

      return {
        success: true,
        ...hideOthersBrokenFlags(
          {
            room: (
              await this.roomUpdateGatewayEffectsService.buildRoomView(
                joinEffects.room,
              )
            ).room,
          },
          this.getAuthenticatedUser(client)?.id,
        ),
      };
    } catch (error) {
      console.error('Failed to join room:', error);
      client.emit('error-message', 'Failed to join room');
      return { success: false, error: 'Internal server error' };
    }
  }

  @SubscribeMessage('watch-room')
  async handleWatchRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    this.activityTracker.recordActivity();

    try {
      if (this.playerRooms.has(client.id)) {
        const errorMessage = 'Already seated in a room';
        client.emit('error-message', errorMessage);
        return { success: false, error: errorMessage };
      }

      const result = await this.watchRoomUseCase.execute({
        roomId: data.roomId,
      });

      if (!result.success || !result.data) {
        const errorMessage = result.error ?? 'Failed to watch room';
        if (
          result.returnToLobby &&
          !this.spectatorGatewayEffectsService.isSpectatorSocket(client.id)
        ) {
          client.emit('back-to-lobby', { reason: 'rematch-preparation' });
        }
        client.emit('error-message', errorMessage);
        return { success: false, error: errorMessage };
      }

      // A join can take a seat while the snapshot was being built.
      if (this.playerRooms.has(client.id)) {
        return { success: false, error: 'Already seated in a room' };
      }

      await this.spectatorGatewayEffectsService.watchRoom(
        client,
        data.roomId,
        result.data.gameState,
      );
      // A game nobody owns is driven by COM alone, and after a restart nothing
      // wakes it until someone looks. A game waiting for its owner stays put.
      if (allowsRoomAction(result.data.room, 'run-game')) {
        this.triggerComAutoPlayIfNeeded(data.roomId);
      }

      return {
        success: true,
        room: toRoomContract(result.data.room),
      };
    } catch (error) {
      console.error('Error in handleWatchRoom:', error);
      client.emit('error-message', 'Failed to watch room');
      return { success: false, error: 'Internal server error' };
    }
  }

  @SubscribeMessage('leave-watch-room')
  async handleLeaveWatchRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    const success = await this.spectatorGatewayEffectsService.leaveRoom(
      client,
      data.roomId,
    );
    if (!success) {
      return { success: false, error: 'Not watching this room' };
    }

    return { success: true };
  }

  @SubscribeMessage('list-rooms')
  async handleListRooms(client: Socket) {
    client.emit('room-options', {
      comStrengths: availableComStrengths(),
    } satisfies RoomOptionsPayload);
    try {
      const rooms = await this.roomService.listRooms();
      this.emitRoomsListToSocket(client, rooms);
    } catch (error) {
      console.error('Failed to list rooms:', error);
    }
  }

  @SubscribeMessage('toggle-player-ready')
  async handleTogglePlayerReady(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: RoomActionPayload,
  ) {
    if (
      this.spectatorGatewayEffectsService.rejectAction(client, 'toggle ready')
    ) {
      return { success: false, error: 'Spectators cannot toggle ready' };
    }
    if (await this.rejectInactiveMutatingAction(client, 'toggle ready')) {
      return { success: false, error: 'Authentication required' };
    }

    try {
      const actorSeatId = await this.resolveClientRoomSeatId(
        data.roomId,
        client,
      );
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.togglePlayerReadyUseCase.execute({
            roomId: data.roomId,
            actorSeatId,
          }),
      );

      if (!result.success || !result.updatedRoom) {
        const error = result.error || 'Failed to toggle ready state';
        client.emit('error-message', error);
        return { success: false, error };
      }

      this.dispatchEvents(
        await this.roomUpdateGatewayEffectsService.buildRoomEvents({
          room: result.updatedRoom,
          scope: 'room',
          roomId: data.roomId,
        }),
      );
      return { success: true };
    } catch (error) {
      console.error('Error in handleTogglePlayerReady:', error);
      return { success: false, error: 'Internal server error' };
    }
  }

  @SubscribeMessage('leave-room')
  async handleLeaveRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: LeaveRoomPayload,
  ) {
    try {
      const authenticatedUser = this.getAuthenticatedUser(client);
      const seatId = await this.resolveClientRoomSeatId(data.roomId, client);
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.leaveRoomUseCase.execute({
            seatId,
            roomId: data.roomId,
          }),
      );

      if (!result.success || !result.data) {
        const errorMessage = result.errorMessage || 'Failed to leave room';
        client.emit('error-message', errorMessage);
        return { success: false, error: errorMessage };
      }

      const {
        seatId: leftSeatId,
        roomDeleted,
        spectatorsBackToLobby,
        roomsList,
        room: remainingRoom,
        statePlayers,
        updatedPlayers,
        gamePausedMessage,
        blowState,
      } = result.data;

      if (roomDeleted) {
        this.clearTurnAckMonitor(data.roomId);
        this.comAutoPlayRecoveryService.clearRoom(data.roomId);
        await this.connectionGatewayEffectsService.sendRoomPlayersBackToLobby({
          server: this.server,
          playerRooms: this.playerRooms,
          roomId: data.roomId,
        });
        await this.spectatorGatewayEffectsService.sendRoomBackToLobby(
          this.server,
          data.roomId,
        );
        this.emitRoomsListToAll(roomsList);
        return { success: true };
      }

      await this.connectionGatewayEffectsService.sendUserSocketsBackToLobby({
        server: this.server,
        playerRooms: this.playerRooms,
        roomId: data.roomId,
        userId: authenticatedUser?.id,
        fallbackSocketId: client.id,
      });

      if (spectatorsBackToLobby) {
        await this.spectatorGatewayEffectsService.sendRoomBackToLobby(
          this.server,
          data.roomId,
        );
        this.emitRoomsListToAll(roomsList);
        return { success: true };
      }

      this.server.to(data.roomId).emit('player-left', {
        seatId: leftSeatId,
        roomId: data.roomId,
      });
      this.queueSpectatorSnapshot(data.roomId);

      this.emitRoomsListToAll(roomsList);
      if (updatedPlayers) {
        this.dispatchEvents([
          this.roomUpdateGatewayEffectsService.buildPlayersEvent({
            players: updatedPlayers,
            scope: 'room',
            roomId: data.roomId,
          }),
        ]);
      }
      // Web reads the host only from room-sync, so a host who leaves mid-game
      // would otherwise leave the new host without a "next round" button.
      if (remainingRoom) {
        this.dispatchEvents(
          await this.roomUpdateGatewayEffectsService.buildRoomEvents({
            room: remainingRoom,
            statePlayers,
            scope: 'room',
            roomId: data.roomId,
          }),
        );
      }
      if (blowState) {
        this.server.to(data.roomId).emit('blow-updated', {
          declarations: blowState.declarations,
          actionHistory: blowState.actionHistory,
          currentHighest: blowState.currentHighestDeclaration,
          lastPasserSeatId: blowState.lastPasserSeatId,
        });
      }

      if (gamePausedMessage) {
        this.server
          .to(data.roomId)
          .emit('game-paused', { message: gamePausedMessage });
        this.queueSpectatorSnapshot(data.roomId);
      } else if (!roomDeleted) {
        this.triggerComAutoPlayIfNeeded(data.roomId);
      }

      return { success: true };
    } catch (error) {
      console.error('Error in handleLeaveRoom:', error);
      return { success: false, error: 'Internal server error' };
    }
  }

  @SubscribeMessage('moderate-player')
  async handleModeratePlayer(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: ModeratePlayerPayload,
  ): Promise<{ success: boolean; error?: string }> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(
        client,
        'moderate players',
      )
    ) {
      return { success: false, error: 'Spectators cannot moderate players' };
    }
    if (await this.rejectInactiveMutatingAction(client, 'moderate players')) {
      return { success: false, error: 'Authentication required' };
    }

    try {
      const requesterSeatId = await this.resolveClientRoomSeatId(
        data.roomId,
        client,
      );
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.moderatePlayerUseCase.execute({
            roomId: data.roomId,
            requesterSeatId,
            targetSeatId: data.targetSeatId,
            action: data.action,
            isPlayerIdle: this.isPlayerIdle(data.roomId, data.targetSeatId),
          }),
      );

      if (!result.success) {
        client.emit('error-message', result.error);
        return { success: false, error: result.error };
      }

      if (result.targetSocketId) {
        const targetSocket = this.server.sockets.sockets.get(
          result.targetSocketId,
        );
        if (targetSocket) {
          await targetSocket.leave(data.roomId);
          this.playerRooms.delete(result.targetSocketId);
          targetSocket.emit(
            'error-message',
            result.mode === 'remove'
              ? 'You were removed from the room by the host'
              : result.message,
          );
          targetSocket.emit('back-to-lobby');
        }
      }

      if (result.mode === 'remove') {
        if (result.roomDeleted) {
          this.clearTurnAckMonitor(data.roomId);
          this.comAutoPlayRecoveryService.clearRoom(data.roomId);
          this.emitRoomsListToAll(result.roomsList);
          return { success: true };
        }

        if (result.updatedRoom) {
          this.dispatchEvents(
            await this.roomUpdateGatewayEffectsService.buildRoomEvents({
              room: result.updatedRoom,
              scope: 'room',
              roomId: data.roomId,
            }),
          );
        }
        this.server.to(data.roomId).emit('player-left', {
          seatId: result.seatId,
          roomId: data.roomId,
        });
        this.queueSpectatorSnapshot(data.roomId);
        this.emitRoomsListToAll(result.roomsList);
        return { success: true };
      }

      this.clearTurnAckMonitor(data.roomId);
      this.server.to(data.roomId).emit('player-converted-to-com', {
        seatId: result.seatId,
        playerName: result.playerName,
        message: result.message,
      });
      this.queueSpectatorSnapshot(data.roomId);
      this.dispatchEvents(
        await this.roomUpdateGatewayEffectsService.buildRoomEvents({
          room: result.updatedRoom,
          scope: 'room',
          roomId: data.roomId,
        }),
      );
      this.server.to(data.roomId).emit('blow-updated', {
        declarations: result.blowState.declarations,
        actionHistory: result.blowState.actionHistory,
        currentHighest: result.blowState.currentHighestDeclaration,
        lastPasserSeatId: result.blowState.lastPasserSeatId,
      });
      this.emitRoomsListToAll(result.roomsList);
      this.triggerComAutoPlayIfNeeded(data.roomId);
      return { success: true };
    } catch (error) {
      console.error('Error in handleModeratePlayer:', error);
      client.emit('error-message', 'Internal server error');
      return { success: false, error: 'Internal server error' };
    }
  }

  @SubscribeMessage('turn-ack')
  async handleTurnAck(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId?: string },
  ): Promise<void> {
    if (this.spectatorGatewayEffectsService.isSpectatorSocket(client.id)) {
      return;
    }
    if (await this.rejectInactiveMutatingAction(client, 'acknowledge turn')) {
      return;
    }

    const roomId = data.roomId || this.playerRooms.get(client.id);
    if (!roomId) {
      return;
    }
    await this.turnMonitorService.acknowledge(
      roomId,
      client.id,
      this.getAuthenticatedUser(client)?.id,
    );
  }

  @SubscribeMessage('sync-game-state')
  async handleSyncGameState(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: SyncGameStatePayload,
  ): Promise<void> {
    if (await this.rejectInactiveMutatingAction(client, 'sync game state')) {
      return;
    }

    const roomId = data.roomId ?? this.playerRooms.get(client.id);
    if (!roomId) {
      return;
    }

    // A spectator gets its spectator view back and never takes a seat here.
    if (this.spectatorGatewayEffectsService.isWatchingRoom(client.id, roomId)) {
      const spectatorSnapshot =
        await this.watchRoomUseCase.buildSnapshot(roomId);
      if (spectatorSnapshot) {
        client.emit('game-state', spectatorSnapshot);
      }
      return;
    }

    let authenticatedUser = this.getAuthenticatedUser(client);
    if (!authenticatedUser) {
      const auth = client.handshake.auth as { token?: unknown };
      const token = auth.token;
      if (typeof token !== 'string') {
        return;
      }

      const refreshedAuthenticatedUser =
        await this.authService.getUserFromSocketToken(token);
      if (!refreshedAuthenticatedUser) {
        return;
      }
      authenticatedUser = refreshedAuthenticatedUser;
      this.setAuthenticatedUser(client, authenticatedUser);
    }

    const user = authenticatedUser;
    const returnToActiveGame = async (): Promise<boolean> => {
      const snapshot = await this.reconnectionUseCase.getActiveGameSnapshot({
        roomId,
        authenticatedUser: user,
      });
      if (!snapshot) return false;

      this.playerRooms.set(client.id, roomId);
      await client.join(roomId);
      client.emit('game-state', snapshot.gameState);
      client.emit('reconnect-token', snapshot.reconnectToken);
      return true;
    };
    if (await returnToActiveGame()) return;

    // Read and sent in the room's queue. A snapshot read before a change but
    // sent after it would put the old room back on the screen.
    const returnedToRoom = await this.roomGameActionQueueService.run(
      roomId,
      async () => {
        const snapshot = await this.reconnectionUseCase.getWaitingRoomSnapshot({
          roomId,
          authenticatedUser: user,
        });
        // The game may have started while this waited for its turn.
        if (!snapshot) return returnToActiveGame();

        this.playerRooms.set(client.id, roomId);
        await client.join(roomId);
        this.dispatchEvents(
          await this.joinRoomGatewayEffectsService.buildRoomEntryEvents({
            clientId: client.id,
            room: snapshot.room,
            selfPlayer: {
              seatId: snapshot.selfSeatId,
              name: snapshot.selfName,
              team: snapshot.selfTeam,
            },
            isHost: snapshot.isHost,
            roomStatus: snapshot.room.status,
            roomsList: snapshot.roomsList,
            roomsListScope: 'socket',
          }),
        );
        return true;
      },
    );
    if (returnedToRoom) return;

    // No seat here any more: send the socket to the lobby so the client
    // drops the stored room. No code, because a failed connect-time restore
    // already sent one with its notice. A spectator, or a socket now in
    // another room, stays where it is.
    const boundRoomId = this.playerRooms.get(client.id);
    if (
      !this.spectatorGatewayEffectsService.isSpectatorSocket(client.id) &&
      (!boundRoomId || boundRoomId === roomId)
    ) {
      await this.connectionGatewayEffectsService.sendSocketBackToLobby({
        server: this.server,
        playerRooms: this.playerRooms,
        socketId: client.id,
        roomId,
      });
    }
  }

  @SubscribeMessage('change-player-team')
  async handleChangePlayerTeam(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: ChangePlayerTeamPayload,
  ): Promise<{ success: boolean }> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(client, 'change teams')
    ) {
      return { success: false };
    }
    if (await this.rejectInactiveMutatingAction(client, 'change teams')) {
      return { success: false };
    }

    try {
      const actorSeatId = await this.resolveClientRoomSeatId(
        data.roomId,
        client,
      );
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.changePlayerTeamUseCase.execute({
            roomId: data.roomId,
            actorSeatId,
            teamChanges: data.teamChanges,
          }),
      );

      if (!result.success || !result.updatedRoom) {
        const error = result.error || 'Failed to change teams';
        client.emit('error-message', error);
        return { success: false };
      }

      this.dispatchEvents(
        await this.roomUpdateGatewayEffectsService.buildRoomEvents({
          room: result.updatedRoom,
          scope: 'room',
          roomId: data.roomId,
        }),
      );

      return { success: true };
    } catch (error) {
      console.error('Error in handleChangePlayerTeam:', error);
      client.emit('error-message', 'Internal server error');
      return { success: false };
    }
  }

  @SubscribeMessage('prepare-rematch')
  async handlePrepareRematch(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: RoomActionPayload,
  ): Promise<{ success: boolean }> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(
        client,
        'prepare rematch',
      )
    )
      return { success: false };
    if (await this.rejectInactiveMutatingAction(client, 'prepare rematch'))
      return { success: false };
    try {
      const actorSeatId = await this.resolveClientRoomSeatId(
        data.roomId,
        client,
      );
      return await this.roomGameActionQueueService.run(
        data.roomId,
        async () => {
          if (!this.prepareRematchUseCase)
            throw new Error('Rematch preparation unavailable');
          const result = await this.prepareRematchUseCase.execute({
            roomId: data.roomId,
            actorSeatId,
          });
          if (!result.success || !result.room) {
            client.emit(
              'error-message',
              result.error || 'Failed to prepare rematch',
            );
            return { success: false };
          }
          await this.spectatorGatewayEffectsService.sendRoomBackToLobby(
            this.server,
            data.roomId,
            { reason: 'rematch-preparation' },
          );
          this.dispatchEvents(
            await this.roomUpdateGatewayEffectsService.buildRoomEvents({
              room: result.room,
              scope: 'room',
              roomId: data.roomId,
            }),
          );
          this.emitRoomsListToAll(await this.roomService.listRooms());
          return { success: true };
        },
      );
    } catch {
      client.emit('error-message', 'Failed to prepare rematch');
      return { success: false };
    }
  }

  @SubscribeMessage('shuffle-teams')
  async handleShuffleTeams(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: RoomActionPayload,
  ): Promise<{ success: boolean }> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(client, 'shuffle teams')
    ) {
      return { success: false };
    }
    if (await this.rejectInactiveMutatingAction(client, 'shuffle teams')) {
      return { success: false };
    }

    try {
      const actorSeatId = await this.resolveClientRoomSeatId(
        data.roomId,
        client,
      );
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.shuffleTeamsUseCase.execute({
            roomId: data.roomId,
            actorSeatId,
          }),
      );
      if (!result.success || !result.updatedRoom) {
        client.emit('error-message', result.error || 'Failed to change teams');
        return { success: false };
      }

      this.dispatchEvents(
        await this.roomUpdateGatewayEffectsService.buildRoomEvents({
          room: result.updatedRoom,
          scope: 'room',
          roomId: data.roomId,
        }),
      );
      return { success: true };
    } catch (error) {
      console.error('Error in handleShuffleTeams:', error);
      client.emit('error-message', 'Internal server error');
      return { success: false };
    }
  }

  @SubscribeMessage('update-team-names')
  async handleUpdateTeamNames(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: UpdateTeamNamesPayload,
  ): Promise<{ success: boolean }> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(
        client,
        'update team names',
      )
    ) {
      return { success: false };
    }
    if (await this.rejectInactiveMutatingAction(client, 'update team names')) {
      return { success: false };
    }

    try {
      const actorSeatId = await this.resolveClientRoomSeatId(
        data.roomId,
        client,
      );
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.updateTeamNamesUseCase.execute({
            ...data,
            actorSeatId,
          }),
      );
      if (!result.success || !result.updatedRoom) {
        client.emit(
          'error-message',
          result.error || 'Failed to update team names',
        );
        return { success: false };
      }

      this.dispatchEvents(
        await this.roomUpdateGatewayEffectsService.buildRoomEvents({
          room: result.updatedRoom,
          scope: 'room',
          roomId: data.roomId,
        }),
      );
      return { success: true };
    } catch (error) {
      console.error('Error in handleUpdateTeamNames:', error);
      client.emit('error-message', 'Internal server error');
      return { success: false };
    }
  }

  @SubscribeMessage('update-com-personality')
  async handleUpdateComPersonality(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: UpdateComPersonalityPayload,
  ): Promise<{ success: boolean }> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(
        client,
        'change the COM personality',
      )
    ) {
      return { success: false };
    }

    // The host taps a COM several times in a row and may start at once. Queue
    // before any lookup, so the last tap wins and none falls behind the start.
    return this.roomGameActionQueueService.run(data.roomId, () =>
      this.updateComPersonality(client, data),
    );
  }

  private async updateComPersonality(
    client: Socket,
    data: UpdateComPersonalityPayload,
  ): Promise<{ success: boolean }> {
    try {
      if (
        await this.rejectInactiveMutatingAction(
          client,
          'change the COM personality',
        )
      ) {
        return { success: false };
      }
      const result = await this.updateComPersonalityUseCase.execute({
        ...data,
        actorSeatId: await this.resolveClientRoomSeatId(data.roomId, client),
      });
      if (!result.success || !result.updatedRoom) {
        client.emit(
          'error-message',
          result.error || 'Failed to change the COM personality',
        );
        return { success: false };
      }

      this.dispatchEvents(
        await this.roomUpdateGatewayEffectsService.buildRoomEvents({
          room: result.updatedRoom,
          scope: 'room',
          roomId: data.roomId,
        }),
      );
      return { success: true };
    } catch (error) {
      console.error('Error in handleUpdateComPersonality:', error);
      client.emit('error-message', 'Internal server error');
      return { success: false };
    }
  }

  @SubscribeMessage('fill-with-com')
  async handleFillWithCom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: RoomActionPayload,
  ): Promise<{ success: boolean }> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(client, 'fill with COM')
    ) {
      return { success: false };
    }
    if (await this.rejectInactiveMutatingAction(client, 'fill with COM')) {
      return { success: false };
    }

    try {
      const actorSeatId = await this.resolveClientRoomSeatId(
        data.roomId,
        client,
      );
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.fillWithComUseCase.execute({
            roomId: data.roomId,
            actorSeatId,
          }),
      );

      if (!result.success || !result.updatedRoom) {
        const error = result.error || 'Failed to fill with COM players';
        client.emit('error-message', error);
        return { success: false };
      }

      this.dispatchEvents(
        await this.roomUpdateGatewayEffectsService.buildRoomEvents({
          room: result.updatedRoom,
          scope: 'room',
          roomId: data.roomId,
        }),
      );
      return { success: true };
    } catch (error) {
      console.error('Error in handleFillWithCom:', error);
      client.emit('error-message', 'Failed to fill with COM players');
      return { success: false };
    }
  }
  //-------Room-------

  //-------Game-------
  @SubscribeMessage('start-game')
  async handleStartGame(client: Socket, data: RoomActionPayload) {
    this.activityTracker.recordActivity();

    if (
      this.spectatorGatewayEffectsService.rejectAction(client, 'start the game')
    ) {
      return { success: false, error: 'Spectators cannot start the game' };
    }
    if (await this.rejectInactiveMutatingAction(client, 'start the game')) {
      return { success: false, error: 'Authentication required' };
    }

    try {
      const actorSeatId = await this.resolveClientRoomSeatId(
        data.roomId,
        client,
      );
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.startGameUseCase.execute({
            actorSeatId,
            roomId: data.roomId,
          }),
      );

      if (!result.success || !result.data) {
        const errorMessage = result.errorMessage || 'Failed to start game';
        client.emit('error-message', errorMessage);
        return { success: false, error: errorMessage };
      }

      const {
        players,
        pointsToWin,
        updatePhase,
        currentTurnSeatId,
        firstTurnRevealEnabled,
      } = result.data;
      const startGameEvents =
        await this.startGameGatewayEffectsService.buildEvents({
          roomId: data.roomId,
          players,
          pointsToWin,
          updatePhase,
          currentTurnSeatId,
          firstTurnRevealEnabled,
        });

      this.dispatchEvents(startGameEvents);

      this.triggerComAutoPlayAfterEvents(data.roomId, startGameEvents);

      return { success: true };
    } catch (error) {
      this.logger.error('Failed to start game', error);
      client.emit('error-message', 'Failed to start game');
      return { success: false, error: 'Failed to start game' };
    }
  }

  @SubscribeMessage('confirm-round-results')
  async handleConfirmRoundResults(client: Socket, data: RoomActionPayload) {
    this.activityTracker.recordActivity();
    if (
      this.spectatorGatewayEffectsService.rejectAction(
        client,
        'confirm round results',
      )
    ) {
      return {
        success: false,
        error: 'Spectators cannot confirm round results',
      };
    }
    if (
      await this.rejectInactiveMutatingAction(client, 'confirm round results')
    ) {
      return { success: false, error: 'Authentication required' };
    }

    try {
      const actorSeatId = await this.resolveClientRoomSeatId(
        data.roomId,
        client,
      );
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        async () => {
          const result = await this.confirmRoundResultsUseCase.execute(
            data.roomId,
            actorSeatId,
          );
          if (result.success)
            await this.processFieldCompletionResult(data.roomId, result);
          return result;
        },
      );
      if (!result.success) {
        client.emit(
          'error-message',
          result.error ?? 'Failed to continue the game',
        );
        return { success: false, error: result.error };
      }
      if (!result.gameOver)
        this.triggerComAutoPlayAfterEvents(data.roomId, result.events ?? []);
      return { success: true };
    } catch (error) {
      this.logger.error('Failed to confirm round results', error);
      client.emit('error-message', 'Failed to continue the game');
      return { success: false, error: 'Failed to continue the game' };
    }
  }

  @SubscribeMessage('declare-blow')
  async handleDeclareBlow(
    client: Socket,
    data: {
      roomId: string;
      declaration: { trumpType: TrumpType; numberOfPairs: number };
    },
  ): Promise<void> {
    this.activityTracker.recordActivity();

    if (
      this.spectatorGatewayEffectsService.rejectAction(client, 'declare blow')
    ) {
      return;
    }
    if (await this.rejectInactiveMutatingAction(client, 'declare blow')) {
      return;
    }

    try {
      const actorId = this.getActorId(client);
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.declareBlowUseCase.execute({
            roomId: data.roomId,
            actorId,
            declaration: data.declaration,
          }),
      );

      if (!result.success) {
        this.logger.warn(
          `declare-blow rejected room=${data.roomId} user=${actorId} reason=${result.error ?? 'unknown'} declaration=${JSON.stringify(data.declaration)}`,
        );
        client.emit('error-message', result.error ?? 'Failed to declare blow');
        return;
      }

      this.dispatchEvents(result.events);
      this.dispatchEvents(result.delayedEvents);
      this.triggerComAutoPlayAfterEvents(
        data.roomId,
        result.delayedEvents ?? [],
      );
    } catch (error) {
      console.error('Error in handleDeclareBlow:', error);
      client.emit('error-message', 'Failed to declare blow');
    }
  }

  @SubscribeMessage('pass-blow')
  async handlePassBlow(
    client: Socket,
    data: { roomId: string },
  ): Promise<void> {
    this.activityTracker.recordActivity();

    if (this.spectatorGatewayEffectsService.rejectAction(client, 'pass blow')) {
      return;
    }
    if (await this.rejectInactiveMutatingAction(client, 'pass blow')) {
      return;
    }

    try {
      const actorId = this.getActorId(client);
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.passBlowUseCase.execute({
            roomId: data.roomId,
            actorId,
          }),
      );

      if (!result.success) {
        this.logger.warn(
          `pass-blow rejected room=${data.roomId} user=${actorId} reason=${result.error ?? 'unknown'}`,
        );
        client.emit('error-message', result.error ?? 'Failed to pass blow');
        return;
      }

      this.dispatchEvents(result.events);
      this.dispatchEvents(result.delayedEvents);
      this.triggerComAutoPlayAfterEvents(
        data.roomId,
        result.delayedEvents ?? [],
      );
    } catch (error) {
      console.error('Error in handlePassBlow:', error);
      client.emit('error-message', 'Failed to pass blow');
    }
  }

  @SubscribeMessage('select-negri')
  async handleSelectNegri(
    client: Socket,
    data: { roomId: string; card: string },
  ): Promise<void> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(client, 'select Negri')
    ) {
      return;
    }
    if (await this.rejectInactiveMutatingAction(client, 'select Negri')) {
      return;
    }

    try {
      const actorId = this.getActorId(client);
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        async () => {
          const actionStartedAt = Date.now();
          const result = await this.selectNegriUseCase.execute({
            roomId: data.roomId,
            actorId,
            card: data.card,
          });
          if (result.success) {
            this.dispatchEvents(result.events);
            await this.reportChomboForCom(data.roomId, actionStartedAt);
          }
          return result;
        },
      );

      if (!result.success) {
        client.emit('error-message', result.error ?? 'Failed to select Negri');
      }
    } catch (error) {
      console.error('Error in handleSelectNegri:', error);
      client.emit('error-message', 'Failed to select Negri');
    }
  }

  @SubscribeMessage('report-chombo')
  async handleReportChombo(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: ReportChomboPayload,
  ): Promise<void> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(client, 'report chombo')
    ) {
      return;
    }
    if (await this.rejectInactiveMutatingAction(client, 'report chombo')) {
      return;
    }

    try {
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        async () => {
          const result = await this.reportChomboUseCase.execute({
            ...data,
            actorId: this.getActorId(client),
          });
          await this.processFieldCompletionResult(data.roomId, result);
          return result;
        },
      );
      if (!result.success) {
        client.emit('error-message', result.error ?? 'Failed to report chombo');
        return;
      }
      // A round this ends waits in round-end, which COM settles for a COM host.
      if (!result.gameOver) {
        this.triggerComAutoPlayAfterEvents(
          data.roomId,
          result.delayedEvents ?? [],
        );
      }
    } catch (error) {
      this.logger.error('Error in handleReportChombo:', error);
      client.emit('error-message', 'Failed to report chombo');
    }
  }

  /**
   * Lets a COM point out the chombo a lone human just made. Runs inside the
   * action's queue slot, so no COM move or field completion gets in between.
   * A failure is only logged: the action itself has already been saved.
   */
  private async reportChomboForCom(
    roomId: string,
    actionStartedAt: number,
  ): Promise<boolean> {
    try {
      const result = await this.reportChomboUseCase.executeForCom(
        roomId,
        actionStartedAt,
      );
      if (!result?.success) return false;
      await this.processFieldCompletionResult(roomId, result);
      return true;
    } catch (error) {
      this.logger.error(`COM chombo report failed in room ${roomId}`, error);
      return false;
    }
  }

  @SubscribeMessage('declare-open')
  async handleDeclareOpen(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ): Promise<void> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(client, 'declare open')
    ) {
      return;
    }
    if (await this.rejectInactiveMutatingAction(client, 'declare open')) {
      return;
    }

    try {
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        async () => {
          const result = await this.declareOpenUseCase.execute({
            roomId: data.roomId,
            actorId: this.getActorId(client),
          });
          await this.processFieldCompletionResult(data.roomId, result);
          return result;
        },
      );
      if (!result.success) {
        client.emit('error-message', result.error ?? 'Failed to declare open');
        return;
      }
      // A round this ends waits in round-end, which COM settles for a COM host.
      if (!result.gameOver) {
        this.triggerComAutoPlayAfterEvents(
          data.roomId,
          result.delayedEvents ?? [],
        );
      }
    } catch (error) {
      this.logger.error('Error in handleDeclareOpen:', error);
      client.emit('error-message', 'Failed to declare open');
    }
  }

  @SubscribeMessage('dev-chombo-scenario')
  async handleDevChomboScenario(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: DevChomboScenarioPayload,
  ): Promise<void> {
    const scenarioUseCase = this.devChomboScenarioUseCase;
    if (!scenarioUseCase) {
      return;
    }
    if (
      this.spectatorGatewayEffectsService.rejectAction(
        client,
        'set up a chombo scenario',
      )
    ) {
      return;
    }
    if (
      await this.rejectInactiveMutatingAction(
        client,
        'set up a chombo scenario',
      )
    ) {
      return;
    }

    try {
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          scenarioUseCase.execute({
            roomId: data.roomId,
            actorId: this.getActorId(client),
            violationType: data.violationType,
          }),
      );
      if (!result.success) {
        client.emit(
          'error-message',
          result.error ?? 'Failed to set up the chombo scenario',
        );
        return;
      }

      // COM steps and field completions queued for the old table must not act
      // on the rearranged one.
      this.comAutoPlayRecoveryService.clearRoom(data.roomId);
      this.dispatchEvents(result.events);
      this.triggerComAutoPlayIfNeeded(data.roomId);
    } catch (error) {
      this.logger.error('Error in handleDevChomboScenario:', error);
      client.emit('error-message', 'Failed to set up the chombo scenario');
    }
  }

  @SubscribeMessage('request-agari')
  async handleRequestAgari(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: RequestAgariPayload,
  ): Promise<void> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(client, 'request Agari')
    ) {
      return;
    }
    if (await this.rejectInactiveMutatingAction(client, 'request Agari')) {
      return;
    }

    try {
      const roomGameState = await this.roomService.getRoomGameState(
        data.roomId,
      );
      const state = roomGameState.getState();
      const requesterSeatId = await this.resolveClientRoomSeatId(
        data.roomId,
        client,
      );
      const winningSeatId = state.blowState.currentHighestDeclaration?.seatId;

      if (
        !canShowAgari(state) ||
        !state.agari ||
        !requesterSeatId ||
        requesterSeatId !== winningSeatId
      ) {
        return;
      }

      const payload: RevealAgariPayload = {
        roomId: data.roomId,
        agari: state.agari,
        message: 'Select a card from your hand as Negri',
        seatId: requesterSeatId,
      };
      client.emit('reveal-agari', payload);
    } catch (error) {
      this.logger.error('Error in handleRequestAgari:', error);
      client.emit('error-message', 'Failed to reveal Agari');
    }
  }

  @SubscribeMessage('play-card')
  async handlePlayCard(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: PlayCardPayload,
  ): Promise<void> {
    this.activityTracker.recordActivity();

    if (
      this.spectatorGatewayEffectsService.rejectAction(client, 'play a card')
    ) {
      return;
    }
    if (await this.rejectInactiveMutatingAction(client, 'play a card')) {
      return;
    }

    try {
      const actorId = this.getActorId(client);
      const { result, reportedByCom } =
        await this.roomGameActionQueueService.run(data.roomId, async () => {
          const actionStartedAt = Date.now();
          const result = await this.playCardUseCase.execute({
            roomId: data.roomId,
            actorId,
            card: data.card,
          });
          if (!result.success) return { result, reportedByCom: false };
          this.dispatchEvents(result.events);
          return {
            result,
            reportedByCom: await this.reportChomboForCom(
              data.roomId,
              actionStartedAt,
            ),
          };
        });

      if (!result.success) {
        client.emit('error-message', result.error ?? 'Failed to play card');
        return;
      }
      if (reportedByCom) return;

      if (result.completeFieldTrigger) {
        this.scheduleFieldCompletion(result.completeFieldTrigger);
      } else {
        this.triggerComAutoPlayIfNeeded(data.roomId);
      }
    } catch (error) {
      console.error('Error in handlePlayCard:', error);
      client.emit('error-message', 'Failed to play card');
    }
  }

  @SubscribeMessage('select-base-suit')
  async handleSelectBaseSuit(
    client: Socket,
    data: { roomId: string; suit: string },
  ): Promise<void> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(
        client,
        'select base suit',
      )
    ) {
      return;
    }
    if (await this.rejectInactiveMutatingAction(client, 'select base suit')) {
      return;
    }

    try {
      const actorId = this.getActorId(client);
      const result = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.selectBaseSuitUseCase.execute({
            roomId: data.roomId,
            actorId,
            suit: data.suit,
          }),
      );

      if (!result.success) {
        client.emit('error-message', result.error ?? 'Cannot select base suit');
        return;
      }

      this.dispatchEvents(result.events);
      this.triggerComAutoPlayIfNeeded(data.roomId);
    } catch (error) {
      console.error('Error in handleSelectBaseSuit:', error);
      client.emit('error-message', 'Failed to select base suit');
    }
  }

  @SubscribeMessage('reveal-broken-hand')
  async handleRevealBrokenHand(
    client: Socket,
    data: RevealBrokenHandPayload,
  ): Promise<void> {
    if (
      this.spectatorGatewayEffectsService.rejectAction(
        client,
        'reveal broken hand',
      )
    ) {
      return;
    }
    if (await this.rejectInactiveMutatingAction(client, 'reveal broken hand')) {
      return;
    }

    try {
      const actorId = this.getActorId(client);
      const seatId = await this.resolveClientRoomSeatId(data.roomId, client);
      const preparation = await this.roomGameActionQueueService.run(
        data.roomId,
        () =>
          this.revealBrokenHandUseCase.prepare({
            roomId: data.roomId,
            actorId,
            seatId,
          }),
      );

      if (!preparation.success || !preparation.followUp) {
        client.emit(
          'error-message',
          preparation.error ?? 'Failed to process broken hand',
        );
        return;
      }

      this.dispatchEvents(preparation.events);
      const delay = preparation.delayMs ?? 0;
      const followUp = preparation.followUp;
      this.finalizeBrokenHandAfterDelay(followUp, delay);
    } catch (error) {
      console.error('Error in handleRevealBrokenHand:', error);
      client.emit('error-message', 'Failed to process broken hand');
    }
  }

  //-------Auth Update-------
  @SubscribeMessage('update-auth')
  async handleUpdateAuth(
    client: Socket,
    data: { token?: string },
  ): Promise<void> {
    try {
      const currentRoomId = this.playerRooms.get(client.id);
      const executeUpdate = () =>
        this.updateAuthUseCase.execute({
          socketId: client.id,
          token: data?.token,
          currentRoomId,
          handshakeName:
            typeof client.handshake.auth?.name === 'string'
              ? client.handshake.auth?.name
              : undefined,
        });
      const result = currentRoomId
        ? await this.roomGameActionQueueService.run(
            currentRoomId,
            executeUpdate,
          )
        : await executeUpdate();

      if (!result.success || !result.authenticatedUser) {
        client.emit('error-message', result.error ?? 'Authentication failed');
        return;
      }

      this.setAuthenticatedUser(client, result.authenticatedUser);

      this.dispatchEvents(result.broadcastEvents);
      this.dispatchEvents(result.roomEvents);
    } catch (error) {
      console.error('[GameGateway] Error in handleUpdateAuth:', error);
      client.emit('error-message', 'Internal server error');
    }
  }
}
