import type {
  BackToLobbyPayload,
  BlowUpdatedPayload,
  BrokenHandRevealedPayload,
  BrokenPayload,
  CardPlayedPayload,
  FieldCompletePayload,
  FieldContract,
  GameMessagePayload,
  GameOverPayload,
  GameStartedPayload,
  GameStatePayload,
  HandUpdatedPayload,
  NewRoundStartedPayload,
  PlayCardPayload,
  PlayerContract,
  PlayerConvertedToComPayload,
  PlayerDisconnectedPayload,
  PlayerIdlePayload,
  PlayerLeftPayload,
  PlaySetupCompletePayload,
  ChomboResolvedPayload,
  DevChomboScenarioPayload,
  OpenDeclaredPayload,
  RequestAgariPayload,
  ReportChomboPayload,
  RevealAgariPayload,
  RoundCancelledPayload,
  RoundResultsPayload,
  SyncGameStatePayload,
  TransportTeamScores,
  TrumpType,
  TurnAckPayload,
  TurnPingPayload,
  UpdatePhasePayload,
  UpdateTurnPayload,
} from './game';
import type {
  ComStrength,
  GameMode,
  GamePlayerJoinedPayload,
  RoomContract,
  RoomPlayerJoinedPayload,
  RoomSyncPayload,
  UpdateComPersonalityPayload,
  UpdateTeamNamesPayload,
} from './room';
import type { SeatId } from './ids';

export interface GatewayAck {
  success: boolean;
  error?: string;
}

export interface RoomAck extends GatewayAck {
  room?: RoomContract;
}

export interface CreateRoomPayload {
  name: string;
  pointsToWin: number;
  gameMode?: GameMode;
  comStrength?: ComStrength;
}

/** Sent with each room list: the COM strengths a new room can be created with. */
export interface RoomOptionsPayload {
  comStrengths: ComStrength[];
}

export interface JoinRoomPayload {
  roomId: string;
}

export interface WatchRoomPayload {
  roomId: string;
}

export interface LeaveWatchRoomPayload {
  roomId: string;
}

export interface LeaveRoomPayload {
  roomId: string;
}

export interface RoomActionPayload {
  roomId: string;
}

export interface ChangePlayerTeamPayload extends RoomActionPayload {
  teamChanges: Record<string, number>;
}

export interface ModeratePlayerPayload {
  roomId: string;
  targetSeatId: SeatId;
  action: 'remove' | 'replace-with-com';
}

export interface DeclareBlowPayload {
  roomId: string;
  declaration: {
    trumpType: TrumpType;
    numberOfPairs: number;
  };
}

export interface PassBlowPayload {
  roomId: string;
}

export interface SelectNegriPayload {
  roomId: string;
  card: string;
}

export interface SelectBaseSuitPayload {
  roomId: string;
  suit: string;
}

export type RevealBrokenHandPayload = RoomActionPayload;

export interface UpdateAuthPayload {
  token?: string;
}

export type AckCallback<TAck extends GatewayAck = GatewayAck> = (
  response: TAck,
) => void;

export interface ClientAckPayloads {
  'create-room': CreateRoomPayload;
  'join-room': JoinRoomPayload;
  'watch-room': WatchRoomPayload;
  'leave-watch-room': LeaveWatchRoomPayload;
  'leave-room': LeaveRoomPayload;
  'toggle-player-ready': RoomActionPayload;
  'change-player-team': ChangePlayerTeamPayload;
  'shuffle-teams': RoomActionPayload;
  'fill-with-com': RoomActionPayload;
  'update-team-names': UpdateTeamNamesPayload;
  'update-com-personality': UpdateComPersonalityPayload;
  'start-game': RoomActionPayload;
  'prepare-rematch': RoomActionPayload;
  'confirm-round-results': RoomActionPayload;
  'moderate-player': ModeratePlayerPayload;
}

export interface ClientAckResponses {
  'create-room': RoomAck;
  'join-room': RoomAck;
  'watch-room': RoomAck;
  'leave-watch-room': GatewayAck;
  'leave-room': GatewayAck;
  'toggle-player-ready': GatewayAck;
  'change-player-team': GatewayAck;
  'shuffle-teams': GatewayAck;
  'fill-with-com': GatewayAck;
  'update-team-names': GatewayAck;
  'update-com-personality': GatewayAck;
  'start-game': GatewayAck;
  'prepare-rematch': GatewayAck;
  'confirm-round-results': GatewayAck;
  'moderate-player': GatewayAck;
}

export type AckableClientEvent = keyof ClientAckPayloads;

export interface ClientToServerEvents {
  'create-room': (
    payload: CreateRoomPayload,
    ack?: AckCallback<RoomAck>,
  ) => void;
  'join-room': (payload: JoinRoomPayload, ack?: AckCallback<RoomAck>) => void;
  'watch-room': (payload: WatchRoomPayload, ack?: AckCallback<RoomAck>) => void;
  'leave-watch-room': (
    payload: LeaveWatchRoomPayload,
    ack?: AckCallback,
  ) => void;
  'list-rooms': () => void;
  'toggle-player-ready': (
    payload: RoomActionPayload,
    ack?: AckCallback,
  ) => void;
  'leave-room': (payload: LeaveRoomPayload, ack?: AckCallback) => void;
  'moderate-player': (
    payload: ModeratePlayerPayload,
    ack?: AckCallback,
  ) => void;
  'turn-ack': (payload: TurnAckPayload) => void;
  'sync-game-state': (payload: SyncGameStatePayload) => void;
  'change-player-team': (
    payload: ChangePlayerTeamPayload,
    ack?: AckCallback,
  ) => void;
  'shuffle-teams': (payload: RoomActionPayload, ack?: AckCallback) => void;
  'update-com-personality': (
    payload: UpdateComPersonalityPayload,
    ack?: AckCallback,
  ) => void;
  'fill-with-com': (payload: RoomActionPayload, ack?: AckCallback) => void;
  'update-team-names': (
    payload: UpdateTeamNamesPayload,
    ack?: AckCallback,
  ) => void;
  'start-game': (payload: RoomActionPayload, ack?: AckCallback) => void;
  'prepare-rematch': (payload: RoomActionPayload, ack?: AckCallback) => void;
  'confirm-round-results': (payload: RoomActionPayload, ack?: AckCallback) => void;
  'declare-blow': (payload: DeclareBlowPayload) => void;
  'pass-blow': (payload: PassBlowPayload) => void;
  'select-negri': (payload: SelectNegriPayload) => void;
  'request-agari': (payload: RequestAgariPayload) => void;
  'play-card': (payload: PlayCardPayload) => void;
  'report-chombo': (payload: ReportChomboPayload) => void;
  'dev-chombo-scenario': (payload: DevChomboScenarioPayload) => void;
  'declare-open': (payload: RoomActionPayload) => void;
  'select-base-suit': (payload: SelectBaseSuitPayload) => void;
  'reveal-broken-hand': (payload: RevealBrokenHandPayload) => void;
  'update-auth': (payload: UpdateAuthPayload) => void;
  'profile-updated': () => void;
}

/**
 * 接続時の auth に入れる通信方式の版。手札の送り方が変わったときに上げ、
 * サーバーは一致しないクライアントの接続を CLIENT_OUTDATED で断る。
 */
export const GAME_PROTOCOL_VERSION = 2;
export const GAME_PROTOCOL_AUTH_KEY = 'clientProtocol';
export const CLIENT_OUTDATED_ERROR_PREFIX = 'CLIENT_OUTDATED';

export interface ServerToClientEvents {
  'update-users': (users: unknown[]) => void;
  'rooms-list': (rooms: RoomContract[]) => void;
  'room-options': (payload: RoomOptionsPayload) => void;
  'room-sync': (payload: RoomSyncPayload) => void;
  'room-player-joined': (payload: RoomPlayerJoinedPayload) => void;
  'set-room-id': (roomId: string) => void;
  'game-player-joined': (payload: GamePlayerJoinedPayload) => void;
  'update-players': (players: PlayerContract[]) => void;
  'game-state': (payload: GameStatePayload) => void;
  'hand-updated': (payload: HandUpdatedPayload) => void;
  'reconnect-token': (reconnectToken: string) => void;
  'game-started': (payload: GameStartedPayload) => void;
  'update-phase': (payload: UpdatePhasePayload) => void;
  'update-turn': (payload: UpdateTurnPayload) => void;
  'blow-updated': (payload: BlowUpdatedPayload) => void;
  'broken-hand-revealed': (payload: BrokenHandRevealedPayload) => void;
  broken: (payload: BrokenPayload) => void;
  'round-cancelled': (payload: RoundCancelledPayload) => void;
  'reveal-agari': (payload: RevealAgariPayload) => void;
  'play-setup-complete': (payload: PlaySetupCompletePayload) => void;
  'chombo-resolved': (payload: ChomboResolvedPayload) => void;
  'open-declared': (payload: OpenDeclaredPayload) => void;
  'card-played': (payload: CardPlayedPayload) => void;
  'field-recovered': () => void;
  'field-updated': (field: FieldContract) => void;
  'field-complete': (payload: FieldCompletePayload) => void;
  'round-results': (payload: RoundResultsPayload) => void;
  'round-reset': (payload: unknown) => void;
  'new-round-started': (payload: NewRoundStartedPayload) => void;
  'game-over': (payload: GameOverPayload) => void;
  'game-paused': (payload: GameMessagePayload) => void;
  'game-resumed': (payload: GameMessagePayload) => void;
  'error-message': (message: string) => void;
  'back-to-lobby': (payload?: BackToLobbyPayload) => void;
  'player-left': (payload: PlayerLeftPayload) => void;
  'player-converted-to-com': (payload: PlayerConvertedToComPayload) => void;
  'player-disconnected': (payload: PlayerDisconnectedPayload) => void;
  'player-idle': (payload: PlayerIdlePayload) => void;
  'player-idle-cleared': (payload: PlayerIdlePayload) => void;
  'turn-ping': (payload: TurnPingPayload) => void;
  'profile-updated': (payload: unknown) => void;
  error: (payload: { message: string }) => void;
}

export interface SocketData {
  userId?: string;
  seatId?: SeatId;
}
