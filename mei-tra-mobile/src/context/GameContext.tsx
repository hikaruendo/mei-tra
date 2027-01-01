import type {
  ComPersonalityName,
  PlayerContract,
  ChomboResolvedPayload,
  OpenDeclaredPayload,
  ReconnectionFailureCode,
  TeamNames,
  TrumpType,
  ChomboViolationType,
  DevChomboScenarioType,
} from '@meitra/contracts/game';
import type {
  AckableClientEvent,
  ChangePlayerTeamPayload,
  ClientAckPayloads,
  JoinRoomPayload,
  ModeratePlayerPayload,
  RoomActionPayload,
} from '@meitra/contracts/socket';
import {
  isComStrength,
  type ComStrength,
  type GameMode,
  type RoomContract,
} from '@meitra/contracts/room';
import { resolveWaitingRoomSync } from '@meitra/game-client/room-sync';
import { asSeatId } from '@meitra/contracts/ids';
import {
  CLIENT_OUTDATED_ERROR_PREFIX,
  GAME_PROTOCOL_AUTH_KEY,
  GAME_PROTOCOL_VERSION,
} from '@meitra/contracts/socket';
import {
  hasBlowActivity,
  resolveLastBlowSeatId,
  shouldAbortRevealOnTurn,
  shouldAbortRevealOnSnapshot,
  type FirstTurnReveal,
} from '@meitra/game-client/first-turn-reveal';
import type {
  DealAnimationCue,
  DealEvent,
} from '@meitra/game-client/deal-animation';
import { io } from 'socket.io-client';
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { AppState } from 'react-native';
import {
  canShowAgari,
  createEmptyGameEventState,
  createGameEventStateFromSnapshot,
  createGameEventStateFromStartedGame,
  reduceGameEvent,
  type GameEventState,
  type GameServerEvent,
} from '@meitra/game-client/game-event-reducer';
import {
  shouldPlayConfirmedNegriSound,
  soundEffectForCancellation,
  soundEffectForCardSelection,
  soundEffectForChomboRuling,
  soundEffectForGameEvent,
  soundEffectForGameResultRole,
} from '@meitra/game-client/sound-effects';
import {
  buildGameResultSnapshot,
  gameResultKey,
  type GameResultSnapshot,
} from '@meitra/game-client/game-result';

import { useAuth } from '@/context/AuthContext';
import { config } from '@/lib/config';
import {
  createEmptyBlowState,
  createStartedGameSnapshot,
  extractDisconnectedSeatIds,
  mergePlayersByIdentity,
  normalizeGameStatePayload,
  resolveSeatId,
  shouldAckTurn,
} from '@/lib/game-state';
import {
  emitForAnswer,
  emitWithAck as emitSocketWithAck,
  type MobileSocket,
} from '@/lib/realtime';
import { bumpProfileRevision } from '@/lib/profile-revisions';
import { roomStorage } from '@/lib/room-storage';
import { serverErrorTranslation } from '@meitra/game-client/server-errors';
import { PENDING_HAND_CARD_TIMEOUT_MS } from '@meitra/game-client/pending-hand-card';
import { getTeamDisplayName } from '@/lib/team-labels';
import type { ComPersonalityResult } from '@/hooks/useComPersonalityChoices';
import { useSoundEffects } from '@/hooks/useSoundEffects';
import { trackEvent } from '@/lib/analytics';
import type {
  ConnectionStatus,
  MobileGameSnapshot,
  MobileRoom,
} from '@/types/game';
import type { FeedbackMessage } from '@/types/feedback';

/**
 * How a notice should read. The web app routes a failed open and an incorrect
 * chombo report to its error style and the successful ones to success; mobile
 * carries the same distinction on the notice itself rather than through the
 * error slot, which is sticky and would mask later messages.
 */
export type NoticeSeverity = 'success' | 'error';

/** A {@link FeedbackMessage} that may also carry a severity. */
export type NoticeMessage =
  | string
  | {
      key: string;
      params?: Record<string, string | number>;
      severity?: NoticeSeverity;
    };

const NEGRI_PROMPT_KEY = 'game.negriPrompt';

interface MobileState {
  rooms: MobileRoom[];
  /** The COM strengths a new room can be created with. A server that never says offers ふつう only. */
  comStrengths: ComStrength[];
  currentRoom: MobileRoom | null;
  game: MobileGameSnapshot | null;
  pendingGamePatches: Partial<MobileGameSnapshot> | null;
  connectionStatus: ConnectionStatus;
  error: FeedbackMessage | null;
  notice: NoticeMessage | null;
  recoveryNotice: FeedbackMessage | null;
  gameResult: GameResultSnapshot | null;
  /** Room the server last dismissed, including a failed restore before it appeared. */
  closedRoomId: string | null;
  /**
   * Set only by the live 'game-started' event; snapshot restores clear it so a
   * reconnect never replays the reveal.
   */
  firstTurnReveal: MobileFirstTurnReveal | null;
  dealAnimationCue: DealAnimationCue | null;
  /**
   * The card sent to the field or to Negri, hidden from the hand until the
   * server answers (shared/game-client/pending-hand-card.ts).
   */
  pendingHandCard: string | null;
  /** True when `pendingHandCard` was played to the field, not set aside as Negri. */
  pendingHandCardToField: boolean;
}

export type MobileFirstTurnReveal = FirstTurnReveal;

type Action =
  | { type: 'connection'; status: ConnectionStatus }
  | { type: 'rooms'; rooms: RoomContract[] }
  | { type: 'room-options'; comStrengths: ComStrength[] }
  | { type: 'room'; room: RoomContract | null; latestMatchId?: string | null }
  | { type: 'game'; game: MobileGameSnapshot }
  | { type: 'patchGame'; patch: Partial<MobileGameSnapshot> }
  | { type: 'players'; players: PlayerContract[] }
  | { type: 'playerDisconnected'; seatId: string }
  | { type: 'playerIdle'; seatId: string }
  | { type: 'playerIdleCleared'; seatId: string }
  | { type: 'playerConvertedToCom'; seatId: string }
  | { type: 'error'; message: FeedbackMessage | null }
  | { type: 'notice'; message: NoticeMessage | null }
  | { type: 'recoveryNotice'; message: FeedbackMessage | null }
  | { type: 'gameResult'; result: GameResultSnapshot | null }
  | { type: 'firstTurnReveal'; reveal: MobileFirstTurnReveal | null }
  | { type: 'dealAnimationCue'; cue: DealAnimationCue | null }
  | { type: 'pendingHandCard'; card: string | null; toField?: boolean }
  | { type: 'resetRoom' }
  | { type: 'finishRoom'; roomId?: string | null; clearResult?: boolean };

type CurrentPlayerAckEvent = Extract<
  AckableClientEvent,
  | 'fill-with-com'
  | 'prepare-rematch'
  | 'shuffle-teams'
  | 'start-game'
  | 'confirm-round-results'
  | 'moderate-player'
  | 'change-player-team'
>;

const initialState: MobileState = {
  rooms: [],
  comStrengths: ['normal'],
  currentRoom: null,
  game: null,
  pendingGamePatches: null,
  connectionStatus: 'disconnected',
  error: null,
  notice: null,
  recoveryNotice: null,
  gameResult: null,
  closedRoomId: null,
  firstTurnReveal: null,
  dealAnimationCue: null,
  pendingHandCard: null,
  pendingHandCardToField: false,
};

/** The server accepted the card once the player's hand no longer holds it. */
function settlePendingHandCard(
  pendingHandCard: string | null,
  game: MobileGameSnapshot | null,
): string | null {
  if (!pendingHandCard) return null;
  return game?.ownHand.includes(pendingHandCard) ? pendingHandCard : null;
}

/**
 * A notice stays until it is dismissed, so the prompt goes once the Negri is
 * set aside, whether an event or a reconnect snapshot says so.
 */
function settleNegriPrompt(
  notice: NoticeMessage | null,
  game: MobileGameSnapshot,
): NoticeMessage | null {
  const isNegriPrompt =
    typeof notice === 'object' && notice?.key === NEGRI_PROMPT_KEY;
  return isNegriPrompt && game.negriCard ? null : notice;
}

const serverErrorFeedback = (message: string): FeedbackMessage => {
  const translation = serverErrorTranslation(message);
  return translation
    ? {
        key: `serverErrors.${translation.key}`,
        params: translation.params,
      }
    : message;
};

function reducer(state: MobileState, action: Action): MobileState {
  switch (action.type) {
    case 'connection':
      return { ...state, connectionStatus: action.status };
    case 'room-options':
      return { ...state, comStrengths: action.comStrengths };
    case 'rooms': {
      const rooms = action.rooms;
      return {
        ...state,
        rooms,
        currentRoom: state.currentRoom
          ? rooms.find((room) => room.id === state.currentRoom?.id) ??
            state.currentRoom
          : null,
      };
    }
    case 'room': {
      const room = action.room;
      const waitingSync = room ? resolveWaitingRoomSync(room, action.latestMatchId, state.game) : null;
      if (waitingSync === 'ignore') return state;
      return {
        ...state,
        currentRoom: room,
        ...(waitingSync === 'apply' || (room?.status === 'waiting' && (state.gameResult || state.game?.gameOver))
          ? {
              game: state.game?.isSpectator
                ? { ...state.game, gamePhase: 'waiting' as const, gameOver: null }
                : null,
              gameResult: null,
              pendingGamePatches: null,
              pendingHandCard: null,
              firstTurnReveal: null,
              dealAnimationCue: null,
            }
          : {}),
        closedRoomId: room ? null : state.closedRoomId,
        rooms: room
          ? [
              ...state.rooms.filter((item) => item.id !== room.id),
              room,
            ]
          : state.rooms,
      };
    }
    case 'game': {
      const game = state.pendingGamePatches
        ? { ...action.game, ...state.pendingGamePatches }
        : action.game;
      return {
        ...state,
        game,
        pendingGamePatches: null,
        error: null,
        notice: settleNegriPrompt(state.notice, game),
        gameResult: game.gameOver ? state.gameResult : null,
        closedRoomId: null,
        pendingHandCard: state.game?.roomId === game.roomId
          && state.game.matchId === game.matchId
          ? settlePendingHandCard(state.pendingHandCard, game)
          : null,
      };
    }
    case 'patchGame':
      if (state.game) {
        const game = { ...state.game, ...action.patch };
        return {
          ...state,
          game,
          notice: settleNegriPrompt(state.notice, game),
          pendingHandCard: settlePendingHandCard(state.pendingHandCard, game),
        };
      }
      return {
        ...state,
        pendingGamePatches: {
          ...state.pendingGamePatches,
          ...action.patch,
        },
      };
    case 'players': {
      const players = action.players;
      const gamePlayers = state.game
        ? mergePlayersByIdentity(state.game.players, players)
        : players;
      const roomPlayers = state.currentRoom
        ? state.currentRoom.players.map((roomPlayer) => {
            const updated = players.find(
              (player) => player.seatId === roomPlayer.seatId,
            );
            return updated ? { ...roomPlayer, ...updated } : roomPlayer;
          })
        : null;

      const game = state.game
        ? {
            ...state.game,
            players: gamePlayers,
            disconnectedSeatIds: extractDisconnectedSeatIds(gamePlayers),
          }
        : null;
      return {
        ...state,
        game,
        currentRoom:
          state.currentRoom && roomPlayers
            ? { ...state.currentRoom, players: roomPlayers }
            : state.currentRoom,
        pendingHandCard: settlePendingHandCard(state.pendingHandCard, game),
      };
    }
    case 'playerDisconnected': {
      if (!state.game) return state;
      return {
        ...state,
        game: {
          ...state.game,
          players: state.game.players.map((p) =>
            p.seatId === action.seatId ? { ...p, socketId: '' } : p,
          ),
          disconnectedSeatIds: state.game.disconnectedSeatIds.includes(
            action.seatId,
          )
            ? state.game.disconnectedSeatIds
            : [...state.game.disconnectedSeatIds, action.seatId],
          idleSeatIds: state.game.idleSeatIds.filter(
            (id) => id !== action.seatId,
          ),
        },
      };
    }
    case 'playerIdle': {
      if (!state.game) return state;
      return {
        ...state,
        game: {
          ...state.game,
          idleSeatIds: state.game.idleSeatIds.includes(action.seatId)
            ? state.game.idleSeatIds
            : [...state.game.idleSeatIds, action.seatId],
        },
      };
    }
    case 'playerIdleCleared': {
      if (!state.game) return state;
      return {
        ...state,
        game: {
          ...state.game,
          idleSeatIds: state.game.idleSeatIds.filter(
            (id) => id !== action.seatId,
          ),
        },
      };
    }
    case 'playerConvertedToCom': {
      if (!state.game) return state;
      return {
        ...state,
        game: {
          ...state.game,
          players: state.game.players.map((player) =>
            player.seatId === action.seatId
              ? {
                  ...player,
                  isCOM: true,
                  socketId: '',
                  userId: undefined,
                  isAuthenticated: false,
                }
              : player,
          ),
          disconnectedSeatIds: state.game.disconnectedSeatIds.filter(
            (id) => id !== action.seatId,
          ),
          idleSeatIds: state.game.idleSeatIds.filter(
            (id) => id !== action.seatId,
          ),
        },
      };
    }
    case 'error':
      return { ...state, error: action.message };
    case 'notice':
      // The banner shows `error ?? notice` and an ordinary error only clears on
      // dismiss, so a newer notice takes the slot instead of being masked by a
      // stale one. The persistent recovery notice lives in its own slot.
      return action.message
        ? { ...state, notice: action.message, error: null }
        : { ...state, notice: null };
    case 'recoveryNotice':
      return { ...state, recoveryNotice: action.message };
    case 'gameResult':
      return { ...state, gameResult: action.result };
    case 'firstTurnReveal':
      return { ...state, firstTurnReveal: action.reveal };
    case 'dealAnimationCue':
      return { ...state, dealAnimationCue: action.cue };
    case 'pendingHandCard':
      return {
        ...state,
        pendingHandCard: action.card,
        pendingHandCardToField: Boolean(action.card && action.toField),
      };
    case 'resetRoom':
      return {
        ...state,
        currentRoom: null,
        game: null,
        pendingGamePatches: null,
        error: null,
        notice: null,
        recoveryNotice: null,
        gameResult: null,
        closedRoomId: null,
        firstTurnReveal: null,
        dealAnimationCue: null,
        pendingHandCard: null,
      };
    case 'finishRoom':
      return {
        ...state,
        gameResult: action.clearResult ? null : state.gameResult,
        closedRoomId:
          state.game?.roomId ?? state.currentRoom?.id ?? action.roomId ?? null,
        currentRoom: null,
        game: null,
        pendingGamePatches: null,
        error: null,
        notice: null,
        recoveryNotice: null,
        firstTurnReveal: null,
        dealAnimationCue: null,
        pendingHandCard: null,
      };
    default:
      return state;
  }
}

interface GameContextValue extends MobileState {
  currentSeatId: string | null;
  isHost: boolean;
  refreshRooms: () => void;
  resumeRoom: (roomId: string) => Promise<void>;
  createRoom: (name: string, pointsToWin: number, gameMode?: GameMode, comStrength?: ComStrength) => Promise<boolean>;
  joinRoom: (roomId: string) => Promise<boolean>;
  watchRoom: (roomId: string) => Promise<boolean>;
  leaveRoom: () => Promise<boolean>;
  fillWithCOM: () => void;
  shuffleTeams: () => void;
  startGame: () => Promise<boolean>;
  prepareRematch: () => Promise<boolean>;
  confirmRoundResults: () => void;
  declareBlow: (trumpType: TrumpType, numberOfPairs: number) => void;
  passBlow: () => void;
  selectNegri: (card: string) => void;
  playCardSelectionSound: () => void;
  playCancelSound: () => void;
  playHandReorderSound: () => void;
  playChomboCue: (correct: boolean) => void;
  playCard: (card: string) => void;
  reportChombo: (violatorSeatId: string, violationType: ChomboViolationType) => void;
  /** Present in development builds only, like the web hook. */
  setupChomboScenario?: (violationType: DevChomboScenarioType) => void;
  declareOpen: () => void;
  selectBaseSuit: (suit: string) => void;
  revealBrokenHand: () => void;
  removePlayer: (targetSeatId: string) => void;
  replaceWithCOM: (targetSeatId: string) => void;
  changePlayerTeam: (teamChanges: Record<string, number>) => void;
  updateTeamNames: (teamNames: TeamNames) => Promise<boolean>;
  updateComPersonality: (com: number, personality: ComPersonalityName | null) => Promise<ComPersonalityResult>;
  clearFeedback: () => void;
  closeGameResult: () => void;
  clearFirstTurnReveal: () => void;
  /** Tells the table to read this player's public profile again. */
  announceProfileUpdate: () => void;
}

const GameContext = createContext<GameContextValue | null>(null);

// Catalogue keys; read through t() at dispatch time.
const reconnectMessageKeys: Record<ReconnectionFailureCode, string> = {
  roomUnavailable: 'game.roomUnavailable',
  sessionInvalid: 'game.sessionInvalid',
  stateInconsistent: 'game.stateInconsistent',
};

const RESYNC_TIMEOUT_MS = 10000;

const toMobileGamePatch = (
  game: GameEventState,
): Partial<MobileGameSnapshot> => ({
  gamePhase: game.gamePhase,
  currentField: game.currentField,
  currentTurnSeatId: game.currentTurnSeatId,
  blowState: game.blowState,
  teamScores: game.teamScores,
  roundSettlement: game.roundSettlement,
  negriCard: game.negriCard,
  negriSeatId: game.negriSeatId,
  revealedAgari: game.revealedAgari,
  revealedHands: game.revealedHands,
  ownHand: game.ownHand,
  spectatorHands: game.spectatorHands,
  openDeclared: game.openDeclared,
  openResolved: game.openResolved,
  gameOver: game.gameOver,
  fields: game.fields,
});

interface ResyncFlight {
  id: number;
  promise: Promise<void>;
  resolve: () => void;
  running: boolean;
  syncStarted: boolean;
  requestedRoomId: string | null;
  targetRoomId: string | null;
  timeout: ReturnType<typeof setTimeout>;
}

export function GameProvider({ children }: PropsWithChildren) {
  const { user, session, getAccessToken } = useAuth();
  const playSoundEffect = useSoundEffects(user?.profile?.sound !== false);
  const [state, dispatch] = useReducer(reducer, initialState);
  const socketRef = useRef<MobileSocket | null>(null);
  const stateRef = useRef(state);
  const gameEventStateRef = useRef(createEmptyGameEventState());
  // Mirrors state.firstTurnReveal for the long-lived socket handlers, which
  // need it synchronously and would otherwise close over a stale value.
  const firstTurnRevealRef = useRef<MobileFirstTurnReveal | null>(null);
  const gameResultTokenRef = useRef(0);
  // Socket通知を対局単位で照合する。値は開始通知と状態同期から取得する。
  const matchIdentityRef = useRef<{ roomId: string; matchId?: string } | null>(null);
  const gameOverKeyRef = useRef<string | null>(null);
  const dealAnimationSequenceRef = useRef(0);
  const pendingNegriCardRef = useRef<string | null>(null);
  const userRef = useRef(user);
  const brokenRequestRef = useRef<string | null>(null);
  const agariRequestRef = useRef<string | null>(null);
  const pendingAckActionsRef = useRef(new Set<string>());
  const resyncFlightRef = useRef<ResyncFlight | null>(null);
  const resyncSequenceRef = useRef(0);
  const authenticatedUserId = user?.id;
  const hasSession = session !== null;
  stateRef.current = state;
  userRef.current = user;
  // Re-sync after reducer-only changes such as 'resetRoom'.
  firstTurnRevealRef.current = state.firstTurnReveal;

  useEffect(() => {
    if (!state.game && !state.currentRoom) {
      gameEventStateRef.current = createEmptyGameEventState();
    }
  }, [state.currentRoom, state.game]);

  useEffect(() => {
    if (!state.pendingHandCard) return;
    const timeout = setTimeout(
      () => dispatch({ type: 'pendingHandCard', card: null }),
      PENDING_HAND_CARD_TIMEOUT_MS,
    );
    return () => clearTimeout(timeout);
  }, [state.pendingHandCard]);

  const resolveCurrentSeatId = useCallback(() => {
    const snapshot = stateRef.current;
    return resolveSeatId(snapshot.game, snapshot.currentRoom, user?.id);
  }, [user?.id]);

  const emitAck = useCallback(
    <TEvent extends AckableClientEvent>(
      event: TEvent,
      payload: ClientAckPayloads[TEvent],
    ) => emitSocketWithAck(socketRef.current, event, payload),
    [],
  );

  const finishResyncFlight = useCallback(
    (roomId?: string, shouldMarkConnected = true) => {
      const flight = resyncFlightRef.current;
      if (!flight) return;
      if (flight.targetRoomId && roomId && flight.targetRoomId !== roomId) {
        return;
      }

      clearTimeout(flight.timeout);
      resyncFlightRef.current = null;
      flight.resolve();

      if (shouldMarkConnected && socketRef.current?.connected) {
        dispatch({ type: 'connection', status: 'connected' });
      }
    },
    [],
  );

  const createResyncFlight = useCallback(() => {
    const existing = resyncFlightRef.current;
    if (existing) return existing;

    const id = ++resyncSequenceRef.current;
    let resolveFlight: () => void = () => undefined;
    const promise = new Promise<void>((resolve) => {
      resolveFlight = resolve;
    });
    const flight: ResyncFlight = {
      id,
      promise,
      resolve: resolveFlight,
      running: false,
      syncStarted: false,
      requestedRoomId: null,
      targetRoomId: null,
      timeout: setTimeout(() => {
        if (resyncFlightRef.current?.id !== id) return;
        resyncFlightRef.current = null;
        resolveFlight();
        dispatch({
          type: 'error',
          message: { key: 'game.resyncIncomplete' },
        });
        // Leaving the status at 'resyncing' would keep every room action
        // disabled until a reply that is not coming.
        if (socketRef.current?.connected) {
          dispatch({ type: 'connection', status: 'connected' });
        }
      }, RESYNC_TIMEOUT_MS),
    };

    resyncFlightRef.current = flight;
    return flight;
  }, []);

  const runResyncFlight = useCallback(
    async (flight: ResyncFlight) => {
      if (flight.running || flight.syncStarted) return;

      const socket = socketRef.current;
      if (!socket || !authenticatedUserId || !hasSession) {
        finishResyncFlight(undefined, false);
        return;
      }

      flight.running = true;
      try {
        const [token, recovery] = await Promise.all([
          getAccessToken(),
          roomStorage.getRecord(),
        ]);
        const targetRoomId = flight.requestedRoomId ?? recovery?.roomId ?? null;

        if (
          resyncFlightRef.current?.id !== flight.id ||
          socketRef.current !== socket ||
          userRef.current?.id !== authenticatedUserId
        ) {
          return;
        }

        if (token && socket.connected) {
          socket.emit('update-auth', { token });
        }

        if (!socket.connected) {
          dispatch({ type: 'connection', status: 'connecting' });
          socket.connect();
          return;
        }

        flight.syncStarted = true;
        flight.targetRoomId = targetRoomId;

        socket.emit('list-rooms');
        if (targetRoomId) {
          dispatch({ type: 'connection', status: 'resyncing' });
          if (recovery?.roomId === targetRoomId && recovery.isSpectator) {
            const response = await emitAck('watch-room', { roomId: targetRoomId });
            if (!response.success && resyncFlightRef.current?.id === flight.id) {
              dispatch({ type: 'error', message: response.error ?? { key: 'game.watchFailed' } });
              finishResyncFlight(targetRoomId);
            }
          } else {
            socket.emit('sync-game-state', { roomId: targetRoomId });
          }
        } else {
          finishResyncFlight(undefined);
        }
      } finally {
        flight.running = false;
      }
    },
    [
      authenticatedUserId,
      emitAck,
      finishResyncFlight,
      getAccessToken,
      hasSession,
    ],
  );

  const resyncActiveRoom = useCallback(() => {
    const flight = createResyncFlight();
    void runResyncFlight(flight);

    return flight.promise;
  }, [createResyncFlight, runResyncFlight]);

  const resumeRoom = useCallback(
    async (roomId: string) => {
      const targetRoomId = roomId.trim();
      if (!targetRoomId) return;

      await roomStorage.set(targetRoomId);

      const activeFlight = resyncFlightRef.current;
      if (
        activeFlight?.syncStarted &&
        activeFlight.targetRoomId !== targetRoomId
      ) {
        finishResyncFlight(undefined, false);
      }

      const flight = createResyncFlight();
      flight.requestedRoomId = targetRoomId;
      void runResyncFlight(flight);
      return flight.promise;
    },
    [createResyncFlight, finishResyncFlight, runResyncFlight],
  );

  const canSendServerAction = useCallback((showError = true) => {
    const status = stateRef.current.connectionStatus;
    if (status === 'connected' && socketRef.current?.connected) {
      return true;
    }

    if (showError) {
      dispatch({
        type: 'error',
        message: {
          key:
            status === 'resyncing'
              ? 'game.resyncWait'
              : 'game.reconnectWait',
        },
      });
    }
    return false;
  }, []);

  const showRecoveryNotice = useCallback((message: FeedbackMessage) => {
    dispatch({ type: 'recoveryNotice', message });
  }, []);

  const clearFeedback = useCallback(() => {
    dispatch({ type: 'error', message: null });
    dispatch({ type: 'notice', message: null });
    dispatch({ type: 'recoveryNotice', message: null });
  }, []);

  useEffect(() => {
    if (!authenticatedUserId || !hasSession) {
      pendingNegriCardRef.current = null;
      finishResyncFlight(undefined, false);
      socketRef.current?.disconnect();
      socketRef.current = null;
      dispatch({ type: 'connection', status: 'disconnected' });
      dispatch({ type: 'resetRoom' });
      return;
    }

    const socket: MobileSocket = io(config.backendUrl, {
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      timeout: 30000,
      auth: async (callback) => {
        const [token, recovery] = await Promise.all([
          getAccessToken(),
          roomStorage.getRecord(),
        ]);
        callback({
          token: token ?? undefined,
          roomId: recovery?.isSpectator ? '' : recovery?.roomId ?? '',
          name:
            userRef.current?.profile?.displayName ||
            userRef.current?.profile?.username ||
            userRef.current?.email ||
            'Player',
          [GAME_PROTOCOL_AUTH_KEY]: GAME_PROTOCOL_VERSION,
        });
      },
    });
    socketRef.current = socket;
    dispatch({ type: 'connection', status: 'connecting' });

    const setRoom = (room: RoomContract, latestMatchId?: string | null) => {
      dispatch({ type: 'room', room, latestMatchId });
      void roomStorage.set(room.id);
    };

    const setFirstTurnReveal = (reveal: MobileFirstTurnReveal | null) => {
      firstTurnRevealRef.current = reveal;
      dispatch({ type: 'firstTurnReveal', reveal });
    };

    const startDealAnimation = (
      event: DealEvent,
      players: readonly PlayerContract[],
    ) => {
      dealAnimationSequenceRef.current += 1;
      dispatch({
        type: 'dealAnimationCue',
        cue: {
          token: dealAnimationSequenceRef.current,
          startedAt: Date.now(),
          seatIds: players.map((player) => player.seatId),
        },
      });
      playSoundEffect(soundEffectForGameEvent(event));
    };

    const applyGameServerEvent = (event: GameServerEvent) => {
      const previous = gameEventStateRef.current;
      const next = reduceGameEvent(previous, event);
      gameEventStateRef.current = next;
      if (next.players !== previous.players) {
        dispatch({ type: 'players', players: next.players });
      }
      const patch = toMobileGamePatch(next);
      dispatch({
        type: 'patchGame',
        // While the start reveal plays, hold the turn back so the animation is
        // not spoiled; `clearFirstTurnReveal` applies it afterwards.
        patch: firstTurnRevealRef.current
          ? { ...patch, currentTurnSeatId: null }
          : patch,
      });
      return next;
    };

    socket.on('connect', () => {
      dispatch({ type: 'error', message: null });
      void resyncActiveRoom();
    });
    socket.on('connect_error', (error) => {
      finishResyncFlight(undefined, false);
      dispatch({ type: 'connection', status: 'connecting' });
      dispatch({
        type: 'error',
        message: error.message.startsWith(CLIENT_OUTDATED_ERROR_PREFIX)
          ? { key: 'game.clientOutdated' }
          : {
              key: 'game.connecting',
              params: { message: error.message },
            },
      });
    });
    socket.on('disconnect', () => {
      pendingNegriCardRef.current = null;
      finishResyncFlight(undefined, false);
      dispatch({ type: 'connection', status: 'connecting' });
    });
    socket.on('room-options', (payload) => {
      const offered = payload.comStrengths.filter(isComStrength);
      dispatch({
        type: 'room-options',
        comStrengths: offered.length > 0 ? offered : ['normal'],
      });
    });
    socket.on('rooms-list', (rooms) => {
      dispatch({ type: 'rooms', rooms });
      if (!resyncFlightRef.current?.targetRoomId) {
        finishResyncFlight(undefined);
      }
    });
    socket.on('room-sync', ({ room, players, latestMatchId }) => {
      const waitingSync = resolveWaitingRoomSync(room, latestMatchId, matchIdentityRef.current);
      if (waitingSync === 'ignore') return;
      if (waitingSync === 'apply') {
        matchIdentityRef.current = null;
        firstTurnRevealRef.current = null;
        pendingNegriCardRef.current = null;
        gameEventStateRef.current = createEmptyGameEventState();
      }
      gameEventStateRef.current = {
        ...gameEventStateRef.current,
        players,
      };
      setRoom(room, latestMatchId);
      dispatch({ type: 'players', players });
      finishResyncFlight(room.id);
    });
    socket.on('set-room-id', (roomId) => {
      void roomStorage.set(roomId);
    });
    socket.on('game-player-joined', (payload) => {
      if (payload.isSelf) {
        void roomStorage.set(payload.roomId);
      }
    });
    socket.on('hand-updated', (payload) => {
      const roomId =
        stateRef.current.game?.roomId ?? stateRef.current.currentRoom?.id;
      if (payload.roomId !== roomId) return;
      applyGameServerEvent({ type: 'hand-updated', payload });
    });
    socket.on('update-players', (players) => {
      gameEventStateRef.current = {
        ...gameEventStateRef.current,
        players,
      };
      dispatch({ type: 'players', players });
      if (stateRef.current.game) {
        dispatch({
          type: 'patchGame',
          patch: {
            disconnectedSeatIds: extractDisconnectedSeatIds(players),
          },
        });
      }
    });
    socket.on('game-state', (payload) => {
      const changedMatch =
        matchIdentityRef.current?.matchId !== payload.matchId ||
        matchIdentityRef.current?.roomId !== payload.roomId;
      matchIdentityRef.current = { roomId: payload.roomId, matchId: payload.matchId };
      if (
        changedMatch ||
        shouldAbortRevealOnSnapshot(firstTurnRevealRef.current, payload) ||
        (!payload.gameOver && gameOverKeyRef.current)
      ) {
        firstTurnRevealRef.current = null;
        dispatch({ type: 'firstTurnReveal', reveal: null });
      }
      if (!payload.gameOver) gameOverKeyRef.current = null;
      pendingNegriCardRef.current = null;
      gameEventStateRef.current = createGameEventStateFromSnapshot(payload);
      const snapshot = normalizeGameStatePayload(payload);
      dispatch({
        type: 'game',
        // The bootstrap snapshot right after game start already carries the
        // chosen seat; hold it back until the reveal finishes.
        game: firstTurnRevealRef.current
          ? { ...snapshot, currentTurnSeatId: null }
          : snapshot,
      });
      if (payload.gameOver) {
        const key = gameResultKey(payload, payload.gameOver);
        if (key && gameOverKeyRef.current !== key) {
          gameResultTokenRef.current += 1;
          const result = buildGameResultSnapshot({
            payload: payload.gameOver,
            players: snapshot.players,
            viewerSeatId: snapshot.youSeatId,
            isSpectator: snapshot.isSpectator,
            teamNames: snapshot.teamNames,
            token: gameResultTokenRef.current,
          });
          if (result) {
            gameOverKeyRef.current = key;
            dispatch({ type: 'gameResult', result });
          }
        }
      }
      void roomStorage.set(payload.roomId, Date.now(), Boolean(payload.isSpectator));
      finishResyncFlight(payload.roomId);
    });
    socket.on('reconnect-token', (seatId) => {
      dispatch({
        type: 'patchGame',
        patch: { youSeatId: asSeatId(seatId) },
      });
    });
    socket.on('game-started', (payload) => {
      matchIdentityRef.current = { roomId: payload.roomId, matchId: payload.matchId };
      pendingNegriCardRef.current = null;
      gameOverKeyRef.current = null;
      startDealAnimation('game-started', payload.players);
      const currentSeatId = resolveSeatId(
        stateRef.current.game,
        stateRef.current.currentRoom,
        userRef.current?.id,
      );
      void trackEvent({ name: 'game_start', params: { spectator: currentSeatId === null } });
      gameEventStateRef.current = createGameEventStateFromStartedGame(payload);
      dispatch({
        type: 'game',
        game: createStartedGameSnapshot(
          payload,
          currentSeatId,
          stateRef.current.currentRoom?.hostSeatId ?? null,
        ),
      });

      // The server holds `update-turn` back for the reveal, so either animate
      // it or, when the reveal is off, apply the turn now rather than idle.
      const animate =
        userRef.current?.profile?.startPlayerAnimation !== false;
      // The payload array is the server roster order, i.e. blow order.
      const lastBlowSeatId = payload.currentTurnSeatId
        ? resolveLastBlowSeatId(
            payload.players.map((player) => player.seatId),
            payload.currentTurnSeatId,
          )
        : null;
      if (payload.currentTurnSeatId && lastBlowSeatId && animate) {
        setFirstTurnReveal({
          roomId: payload.roomId,
          seatId: payload.currentTurnSeatId,
          lastBlowSeatId,
          token: Date.now(),
        });
      } else {
        setFirstTurnReveal(null);
        if (payload.currentTurnSeatId) {
          // Reduce it rather than patching directly, so the shared reducer
          // agrees and a later event cannot blank the turn again.
          applyGameServerEvent({
            type: 'update-turn',
            payload: payload.currentTurnSeatId,
          });
        }
      }

      void roomStorage.set(payload.roomId);
    });
    socket.on('update-phase', (payload) => {
      applyGameServerEvent({ type: 'update-phase', payload });
    });
    socket.on('update-turn', (currentTurnSeatId) => {
      if (
        shouldAbortRevealOnTurn(firstTurnRevealRef.current, currentTurnSeatId)
      ) {
        setFirstTurnReveal(null);
      }
      applyGameServerEvent({ type: 'update-turn', payload: currentTurnSeatId });
      const roomId = stateRef.current.game?.roomId;
      if (shouldAckTurn(stateRef.current.game, roomId)) {
        socket.emit('turn-ack', { roomId });
      }
    });
    socket.on('blow-updated', (payload) => {
      // A player whose reveal is disabled can declare before our animation
      // ends; cut it short rather than narrate a turn that already moved.
      if (hasBlowActivity(payload)) {
        setFirstTurnReveal(null);
      }
      applyGameServerEvent({ type: 'blow-updated', payload });
    });
    socket.on('broken-hand-revealed', (payload) => {
      applyGameServerEvent({ type: 'broken-hand-revealed', payload });
    });
    socket.on('broken', (payload) => {
      pendingNegriCardRef.current = null;
      startDealAnimation('broken', payload.players);
      applyGameServerEvent({ type: 'broken', payload });
      dispatch({ type: 'notice', message: { key: 'game.redealHand' } });
    });
    socket.on('round-cancelled', (payload) => {
      pendingNegriCardRef.current = null;
      startDealAnimation('round-cancelled', payload.players);
      applyGameServerEvent({ type: 'round-cancelled', payload });
      if (payload.reason === 'field-recovery') {
        showRecoveryNotice({ key: 'game.fieldRecoveryRedeal' });
      } else {
        dispatch({
          type: 'notice',
          message: { key: 'game.redealAllPass' },
        });
      }
    });
    socket.on('reveal-agari', (payload) => {
      const roomId =
        stateRef.current.game?.roomId ?? stateRef.current.currentRoom?.id;
      // Sent to every connection of the user, so a screen outside this game
      // must not show the prompt.
      if (payload.roomId !== roomId) return;
      const { negriCard, players } = applyGameServerEvent({ type: 'reveal-agari', payload });
      // Four jacks are redealt by the server, so there is no Negri to choose.
      const awaitsRedeal = players.some(
        ({ seatId, hasRequiredBroken }) => seatId === payload.seatId && hasRequiredBroken,
      );
      // Pro mode shows no prompt: a declarer who forgets the Negri can be
      // reported for it. payload.message is fixed English, so the prompt comes
      // from the translations.
      if (stateRef.current.game?.gameMode !== 'pro' && !negriCard && !awaitsRedeal) {
        dispatch({ type: 'notice', message: { key: NEGRI_PROMPT_KEY } });
      }
    });
    socket.on('play-setup-complete', (payload) => {
      const pendingNegriCard = pendingNegriCardRef.current;
      pendingNegriCardRef.current = null;
      if (shouldPlayConfirmedNegriSound(pendingNegriCard, payload.negriCard)) {
        playSoundEffect(soundEffectForGameEvent('play-setup-complete'));
      }
      applyGameServerEvent({ type: 'play-setup-complete', payload });
    });
    socket.on('card-played', (payload) => {
      playSoundEffect(soundEffectForGameEvent('card-played'));
      applyGameServerEvent({ type: 'card-played', payload });
    });
    socket.on('field-recovered', () => {
      showRecoveryNotice({ key: 'game.fieldRecoveryRestored' });
    });
    socket.on('field-updated', (field) => {
      applyGameServerEvent({ type: 'field-updated', payload: field });
    });
    socket.on('field-complete', (payload) => {
      applyGameServerEvent({ type: 'field-complete', payload });
    });
    socket.on('round-results', (payload) => {
      applyGameServerEvent({ type: 'round-results', payload });
    });
    socket.on('new-round-started', (payload) => {
      pendingNegriCardRef.current = null;
      startDealAnimation('new-round-started', payload.players);
      applyGameServerEvent({ type: 'new-round-started', payload });
    });
    socket.on('game-over', (payload) => {
      pendingNegriCardRef.current = null;
      const game = stateRef.current.game;
      const identity = matchIdentityRef.current;
      const key = identity ? gameResultKey(identity, payload) : null;
      if (!game || !key || gameOverKeyRef.current === key) return;
      gameOverKeyRef.current = key;
      gameResultTokenRef.current += 1;
      const result = buildGameResultSnapshot({
        payload,
        players: game.players,
        viewerSeatId: game.youSeatId,
        isSpectator: game.isSpectator,
        teamNames: game.teamNames,
        token: gameResultTokenRef.current,
      });
      void trackEvent({
        name: 'game_finish',
        params: { result: result?.viewerRole ?? 'unknown' },
      });
      if (result) {
        dispatch({ type: 'gameResult', result });
        playSoundEffect(soundEffectForGameResultRole(result.viewerRole));
      }
    });
    socket.on('game-paused', ({ message }) => {
      dispatch({ type: 'patchGame', patch: { paused: true } });
      dispatch({ type: 'notice', message });
    });
    // Sent only when joining a game in progress. Its text is English, so the
    // app shows its own.
    socket.on('game-resumed', () => {
      dispatch({ type: 'patchGame', patch: { paused: false } });
      dispatch({ type: 'notice', message: { key: 'game.joinedActiveGame' } });
    });
    socket.on('error-message', (message: string) => {
      pendingNegriCardRef.current = null;
      dispatch({ type: 'pendingHandCard', card: null });
      dispatch({ type: 'error', message: serverErrorFeedback(message) });
    });
    socket.on('open-declared', (payload: OpenDeclaredPayload) => {
      applyGameServerEvent({ type: 'open-declared', payload });
      dispatch({
        type: 'notice',
        message: payload.valid
          ? { key: 'game.openDeclared', severity: 'success' }
          : {
              key: 'game.openInvalid',
              severity: 'error',
              params: {
                teamName: getTeamDisplayName(
                  payload.awardedTeam,
                  stateRef.current.game?.teamNames,
                ),
              },
            },
      });
    });
    socket.on('chombo-resolved', (payload: ChomboResolvedPayload) => {
      dispatch({ type: 'patchGame', patch: { teamScores: payload.scores } });
      if (payload.scorePending) {
        dispatch({ type: 'notice', message: null });
        return;
      }
      dispatch({
        type: 'notice',
        message: {
          key: payload.isCorrect ? 'game.chomboCorrect' : 'game.chomboIncorrect',
          severity: payload.isCorrect ? 'success' : 'error',
          params: {
            teamName: getTeamDisplayName(
              payload.awardedTeam,
              stateRef.current.game?.teamNames,
            ),
          },
        },
      });
    });
    socket.on('back-to-lobby', (payload) => {
      pendingNegriCardRef.current = null;
      void roomStorage.clear();
      dispatch({
        type: 'finishRoom',
        clearResult: payload?.reason === 'rematch-preparation' || Boolean(payload?.code && stateRef.current.game?.isSpectator),
        roomId:
          resyncFlightRef.current?.targetRoomId ??
          resyncFlightRef.current?.requestedRoomId,
      });
      finishResyncFlight(undefined);
      if (payload?.code) {
        dispatch({
          type: 'notice',
          message: { key: reconnectMessageKeys[payload.code] },
        });
      }
    });
    socket.on('player-left', ({ seatId }) => {
      if (seatId === asSeatId(resolveCurrentSeatId() ?? '')) {
        void roomStorage.clear();
        dispatch({ type: 'resetRoom' });
      }
    });
    socket.on('profile-updated', (payload) => {
      const userId = (payload as { userId?: unknown } | null)?.userId;
      if (typeof userId === 'string') bumpProfileRevision(userId);
    });
    socket.on('turn-ping', ({ roomId }) => {
      if (shouldAckTurn(stateRef.current.game, roomId)) {
        socket.emit('turn-ack', { roomId });
      }
    });
    socket.on('round-reset', () => {
      pendingNegriCardRef.current = null;
      gameEventStateRef.current = {
        ...gameEventStateRef.current,
        blowState: createEmptyBlowState(),
      };
      dispatch({
        type: 'patchGame',
        patch: {
          blowState: createEmptyBlowState(),
        },
      });
    });
    socket.on('player-disconnected', (payload) => {
      const seatId = payload.seatId;
      const playerName = (payload as { playerName?: string }).playerName;
      gameEventStateRef.current = {
        ...gameEventStateRef.current,
        players: gameEventStateRef.current.players.map((player) =>
          player.seatId === seatId
            ? {
                ...player,
                socketId: '',
                name: playerName ?? player.name,
              }
            : player,
        ),
      };
      dispatch({ type: 'playerDisconnected', seatId: seatId });
      dispatch({
        type: 'notice',
        message: {
          key: 'game.playerDisconnected',
          params: { name: playerName ?? seatId },
        },
      });
    });
    socket.on('player-idle', (payload) => {
      const seatId = payload.seatId;
      const playerName = (payload as { playerName?: string }).playerName;
      dispatch({ type: 'playerIdle', seatId: seatId });
      dispatch({
        type: 'notice',
        message: {
          key: 'game.playerIdle',
          params: { name: playerName ?? seatId },
        },
      });
    });
    socket.on('player-idle-cleared', ({ seatId }) => {
      dispatch({ type: 'playerIdleCleared', seatId });
    });
    socket.on(
      'player-converted-to-com',
      ({ seatId, playerName, message }) => {
        gameEventStateRef.current = {
          ...gameEventStateRef.current,
          players: gameEventStateRef.current.players.map((player) =>
            player.seatId === seatId
              ? { ...player, isCOM: true, socketId: '' }
              : player,
          ),
        };
        dispatch({ type: 'playerConvertedToCom', seatId });
        if (seatId === asSeatId(resolveCurrentSeatId() ?? '')) {
          void roomStorage.clear();
          dispatch({ type: 'resetRoom' });
        }
        dispatch({ type: 'notice', message:
            message ??
            { key: 'game.playerReplacedByCom', params: { name: playerName ?? seatId } } });
      },
    );
    socket.connect();

    return () => {
      pendingNegriCardRef.current = null;
      finishResyncFlight(undefined, false);
      socket.removeAllListeners();
      socket.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [
    authenticatedUserId,
    finishResyncFlight,
    getAccessToken,
    hasSession,
    playSoundEffect,
    resyncActiveRoom,
    resolveCurrentSeatId,
    showRecoveryNotice,
  ]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void resyncActiveRoom();
      }
    });

    return () => subscription.remove();
  }, [resyncActiveRoom]);

  useEffect(() => {
    if (!session?.access_token || !socketRef.current?.connected) return;
    socketRef.current.emit('update-auth', { token: session.access_token });
  }, [session?.access_token]);

  useEffect(() => {
    const game = state.game;
    if (!canSendServerAction(false)) return;
    if (!game || game.gamePhase !== 'blow' || !game.youSeatId) {
      brokenRequestRef.current = null;
      return;
    }

    const currentPlayer = game.players.find(
      (player) => player.seatId === game.youSeatId,
    );
    // Pro mode lets the player keep four jacks, so it only reveals on request.
    // The declaration winner's fourth jack came from the agari, just before the
    // play phase arrives, and the server reveals that hand by itself.
    if (
      game.gameMode === 'pro' ||
      !currentPlayer?.hasRequiredBroken ||
      game.blowState.currentHighestDeclaration?.seatId === game.youSeatId
    ) {
      brokenRequestRef.current = null;
      return;
    }

    const key = `${game.roomId}:${game.youSeatId}:${game.ownHand.join(',')}`;
    if (brokenRequestRef.current === key) return;
    brokenRequestRef.current = key;
    socketRef.current?.emit('reveal-broken-hand', {
      roomId: game.roomId,
    });
  }, [canSendServerAction, state.connectionStatus, state.game]);

  useEffect(() => {
    const game = state.game;
    if (!canSendServerAction(false)) return;
    const declaration = game?.blowState.currentHighestDeclaration;
    if (
      !game ||
      game.gamePhase !== 'play' ||
      !game.youSeatId ||
      declaration?.seatId !== game.youSeatId ||
      game.revealedAgari ||
      !canShowAgari(game)
    ) {
      agariRequestRef.current = null;
      return;
    }

    const key = `${game.roomId}:${declaration.timestamp}`;
    if (agariRequestRef.current === key) return;
    agariRequestRef.current = key;
    socketRef.current?.emit('request-agari', { roomId: game.roomId });
  }, [canSendServerAction, state.connectionStatus, state.game]);

  const refreshRooms = useCallback(() => {
    void resyncActiveRoom();
  }, [resyncActiveRoom]);

  const createRoom = useCallback(
    async (name: string, pointsToWin: number, gameMode: GameMode = 'normal', comStrength: ComStrength = 'normal') => {
      if (!canSendServerAction()) return false;
      const response = await emitAck('create-room', {
        name: name.trim(),
        pointsToWin,
        gameMode,
        comStrength,
      });
      if (!response.success || !response.room) {
        dispatch({
          type: 'error',
          message: response.error ?? { key: 'game.createRoomFailed' },
        });
        return false;
      }

      dispatch({ type: 'room', room: response.room });
      await roomStorage.set(response.room.id);
      void trackEvent({
        name: 'room_create',
        params: { game_mode: gameMode, com_strength: comStrength },
      });
      return true;
    },
    [canSendServerAction, emitAck],
  );

  const joinRoom = useCallback(
    async (roomId: string) => {
      if (!canSendServerAction()) return false;
      if (!user) return false;
      const payload: JoinRoomPayload = { roomId };
      const response = await emitAck('join-room', payload);
      if (!response.success || !response.room) {
        dispatch({
          type: 'error',
          message: response.error
            ? serverErrorFeedback(response.error)
            : { key: 'game.joinRoomFailed' },
        });
        return false;
      }

      dispatch({ type: 'room', room: response.room });
      await roomStorage.set(roomId);
      void trackEvent({ name: 'room_join' });
      return true;
    },
    [canSendServerAction, emitAck, user],
  );

  const watchRoom = useCallback(
    async (roomId: string) => {
      if (!canSendServerAction()) return false;
      const response = await emitAck('watch-room', { roomId });
      if (!response.success || !response.room) {
        dispatch({
          type: 'error',
          message: response.error ?? { key: 'game.watchFailed' },
        });
        return false;
      }

      dispatch({ type: 'room', room: response.room });
      await roomStorage.set(roomId, Date.now(), true);
      return true;
    },
    [canSendServerAction, emitAck],
  );

  const leaveRoom = useCallback(async () => {
    if (!canSendServerAction()) return false;

    const snapshot = stateRef.current;
    const roomId = snapshot.game?.roomId ?? snapshot.currentRoom?.id;
    if (!roomId) return true;

    const response = snapshot.game?.isSpectator
      ? await emitAck('leave-watch-room', { roomId })
      : await emitAck('leave-room', { roomId });

    if (!response.success) {
      dispatch({
        type: 'error',
        message: response.error ?? { key: 'game.leaveFailed' },
      });
      return false;
    }

    await roomStorage.clear();
    pendingNegriCardRef.current = null;
    dispatch({ type: 'resetRoom' });
    socketRef.current?.emit('list-rooms');
    return true;
  }, [canSendServerAction, emitAck]);

  const withCurrentPlayer = useCallback(
    async (event: CurrentPlayerAckEvent) => {
      if (!canSendServerAction()) return false;
      const roomId =
        stateRef.current.game?.roomId ?? stateRef.current.currentRoom?.id;
      if (!roomId) {
        dispatch({ type: 'error', message: { key: 'game.playerUnknown' } });
        return false;
      }

      const actionKey = `${event}:${roomId}`;
      if (pendingAckActionsRef.current.has(actionKey)) return false;
      pendingAckActionsRef.current.add(actionKey);

      try {
        const payload: RoomActionPayload = { roomId };
        const response = await emitAck(event, payload);
        if (!response.success) {
          dispatch({
            type: 'error',
            message: response.error ?? { key: 'game.actionFailed' },
          });
        }
        return response.success;
      } finally {
        pendingAckActionsRef.current.delete(actionKey);
      }
    },
    [canSendServerAction, emitAck],
  );

  const fillWithCOM = useCallback(() => {
    void withCurrentPlayer('fill-with-com');
  }, [withCurrentPlayer]);

  const shuffleTeams = useCallback(() => {
    void withCurrentPlayer('shuffle-teams');
  }, [withCurrentPlayer]);

  const prepareRematch = useCallback(
    () => withCurrentPlayer('prepare-rematch'),
    [withCurrentPlayer],
  );

  const startGame = useCallback(() => {
    return withCurrentPlayer('start-game');
  }, [withCurrentPlayer]);

  const confirmRoundResults = useCallback(() => {
    if (stateRef.current.game?.gamePhase !== 'round-end') return;
    void withCurrentPlayer('confirm-round-results');
  }, [withCurrentPlayer]);

  const emitOneWayAction = useCallback(
    (actionName: string, roomId: string, emit: () => void) => {
      if (!canSendServerAction()) return;
      const game = stateRef.current.game;
      const actionKey = [
        actionName,
        roomId,
        game?.currentTurnSeatId ?? '',
        game?.currentField?.cards.join(',') ?? '',
        game?.blowState.actionHistory.length ?? 0,
      ].join(':');
      if (pendingAckActionsRef.current.has(actionKey)) return;
      pendingAckActionsRef.current.add(actionKey);
      emit();
      setTimeout(() => pendingAckActionsRef.current.delete(actionKey), 2000);
    },
    [canSendServerAction],
  );

  const declareBlow = useCallback(
    (trumpType: TrumpType, numberOfPairs: number) => {
      const game = stateRef.current.game;
      if (!game || game.currentTurnSeatId !== game.youSeatId) {
        dispatch({ type: 'error', message: { key: 'game.notYourBlowTurn' } });
        return;
      }
      emitOneWayAction('declare-blow', game.roomId, () => {
        socketRef.current?.emit('declare-blow', {
          roomId: game.roomId,
          declaration: { trumpType, numberOfPairs },
        });
      });
    },
    [emitOneWayAction],
  );

  const passBlow = useCallback(() => {
    const game = stateRef.current.game;
    if (!game || game.currentTurnSeatId !== game.youSeatId) {
      dispatch({ type: 'error', message: { key: 'game.notYourBlowTurn' } });
      return;
    }
    emitOneWayAction('pass-blow', game.roomId, () => {
      socketRef.current?.emit('pass-blow', { roomId: game.roomId });
    });
  }, [emitOneWayAction]);

  const selectNegri = useCallback((card: string) => {
    const game = stateRef.current.game;
    if (!game) return;
    emitOneWayAction('select-negri', game.roomId, () => {
      pendingNegriCardRef.current = card;
      socketRef.current?.emit('select-negri', { roomId: game.roomId, card });
      dispatch({ type: 'pendingHandCard', card });
    });
  }, [emitOneWayAction]);

  const playCardSelectionSound = useCallback(() => {
    playSoundEffect(soundEffectForCardSelection());
  }, [playSoundEffect]);

  const playCancelSound = useCallback(() => {
    playSoundEffect(soundEffectForCancellation());
  }, [playSoundEffect]);

  const playChomboCue = useCallback((correct: boolean) => {
    playSoundEffect(soundEffectForChomboRuling(correct));
  }, [playSoundEffect]);

  const playHandReorderSound = useCallback(() => {
    playSoundEffect('handReorder');
  }, [playSoundEffect]);

  const playCard = useCallback((card: string) => {
    const game = stateRef.current.game;
    if (!game || game.currentTurnSeatId !== game.youSeatId) {
      dispatch({ type: 'error', message: { key: 'game.notYourPlayTurn' } });
      return;
    }
    emitOneWayAction('play-card', game.roomId, () => {
      socketRef.current?.emit('play-card', { roomId: game.roomId, card });
      dispatch({ type: 'pendingHandCard', card, toField: true });
    });
  }, [emitOneWayAction]);

  const declareOpen = useCallback(() => {
    const game = stateRef.current.game;
    if (!game) return;
    emitOneWayAction('declare-open', game.roomId, () => {
      socketRef.current?.emit('declare-open', { roomId: game.roomId });
    });
  }, [emitOneWayAction]);

  const reportChombo = useCallback((violatorSeatId: string, violationType: ChomboViolationType) => {
    const game = stateRef.current.game;
    if (!game) return;
    emitOneWayAction('report-chombo', game.roomId, () => {
      socketRef.current?.emit('report-chombo', {
        roomId: game.roomId,
        violatorSeatId: asSeatId(violatorSeatId),
        violationType,
      });
    });
  }, [emitOneWayAction]);

  const setupChomboScenario = useCallback((violationType: DevChomboScenarioType) => {
    const game = stateRef.current.game;
    if (!game) return;
    emitOneWayAction('dev-chombo-scenario', game.roomId, () => {
      socketRef.current?.emit('dev-chombo-scenario', {
        roomId: game.roomId,
        violationType,
      });
    });
  }, [emitOneWayAction]);

  const selectBaseSuit = useCallback((suit: string) => {
    const game = stateRef.current.game;
    if (!game) return;
    emitOneWayAction('select-base-suit', game.roomId, () => {
      socketRef.current?.emit('select-base-suit', {
        roomId: game.roomId,
        suit,
      });
    });
  }, [emitOneWayAction]);

  const revealBrokenHand = useCallback(() => {
    const game = stateRef.current.game;
    if (!game?.youSeatId) return;
    emitOneWayAction('reveal-broken-hand', game.roomId, () => {
      socketRef.current?.emit('reveal-broken-hand', {
        roomId: game.roomId,
      });
    });
  }, [emitOneWayAction]);

  const removePlayer = useCallback(
    (targetSeatId: string) => {
      if (!canSendServerAction()) return;
      const roomId =
        stateRef.current.game?.roomId ?? stateRef.current.currentRoom?.id;
      if (!roomId) return;
      const payload: ModeratePlayerPayload = {
        roomId,
        targetSeatId: asSeatId(targetSeatId),
        action: 'remove',
      };
      void emitAck('moderate-player', payload);
    },
    [canSendServerAction, emitAck],
  );

  const replaceWithCOM = useCallback(
    (targetSeatId: string) => {
      if (!canSendServerAction()) return;
      const roomId =
        stateRef.current.game?.roomId ?? stateRef.current.currentRoom?.id;
      if (!roomId) return;
      const payload: ModeratePlayerPayload = {
        roomId,
        targetSeatId: asSeatId(targetSeatId),
        action: 'replace-with-com',
      };
      void emitAck('moderate-player', payload);
    },
    [canSendServerAction, emitAck],
  );

  const changePlayerTeam = useCallback(
    (teamChanges: Record<string, number>) => {
      if (!canSendServerAction()) return;
      const roomId =
        stateRef.current.game?.roomId ?? stateRef.current.currentRoom?.id;
      if (!roomId) return;
      const payload: ChangePlayerTeamPayload = { roomId, teamChanges };
      void emitAck('change-player-team', payload);
    },
    [canSendServerAction, emitAck],
  );

  const updateTeamNames = useCallback(
    async (teamNames: TeamNames) => {
      if (!canSendServerAction()) return false;
      const roomId =
        stateRef.current.game?.roomId ?? stateRef.current.currentRoom?.id;
      if (!roomId) return false;
      return (await emitAck('update-team-names', { roomId, teamNames })).success;
    },
    [canSendServerAction, emitAck],
  );

  const updateComPersonality = useCallback(
    async (com: number, personality: ComPersonalityName | null): Promise<ComPersonalityResult> => {
      const roomId = stateRef.current.currentRoom?.id;
      const socket = socketRef.current;
      if (!roomId) return 'refused';
      if (!socket || !canSendServerAction(false)) return 'unanswered';
      const answer = await emitForAnswer(socket, 'update-com-personality', {
        roomId,
        comNumber: com,
        personality,
      });
      // 接続したまま返事が来ないときは、サーバーにある値の表示に戻す。
      if (!answer) return socket.connected ? 'refused' : 'unanswered';
      return answer.success ? 'saved' : 'refused';
    },
    [canSendServerAction],
  );

  const announceProfileUpdate = useCallback(() => {
    if (socketRef.current?.connected) socketRef.current.emit('profile-updated');
  }, []);

  const currentSeatId = useMemo(
    () => resolveSeatId(state.game, state.currentRoom, user?.id),
    [state.currentRoom, state.game, user?.id],
  );
  // The room snapshot is refreshed after host changes; the game snapshot is
  // captured at game start and can still contain the previous host seat.
  const isHost =
    Boolean(currentSeatId) &&
    (state.currentRoom?.hostSeatId ?? state.game?.hostSeatId) ===
      currentSeatId;

  const value = useMemo<GameContextValue>(
    () => ({
      ...state,
      currentSeatId,
      isHost,
      refreshRooms,
      resumeRoom,
      createRoom,
      joinRoom,
      watchRoom,
      leaveRoom,
      fillWithCOM,
      shuffleTeams,
      startGame,
      prepareRematch,
      confirmRoundResults,
      declareBlow,
      passBlow,
      selectNegri,
      playCardSelectionSound,
      playCancelSound,
      playHandReorderSound,
      playChomboCue,
      playCard,
      reportChombo,
      // The server refuses it in production too; this keeps the entry point
      // out of release builds.
      ...(__DEV__ ? { setupChomboScenario } : {}),
      declareOpen,
      selectBaseSuit,
      revealBrokenHand,
      removePlayer,
      replaceWithCOM,
      changePlayerTeam,
      updateTeamNames,
      updateComPersonality,
      clearFeedback,
      // Closing the result also forgets the room, as on web, so the room list
      // does not open it again while the leave request is still in flight.
      closeGameResult: () => {
        pendingNegriCardRef.current = null;
        void roomStorage.clear();
        dispatch({ type: 'resetRoom' });
      },
      announceProfileUpdate,
      clearFirstTurnReveal: () => {
        firstTurnRevealRef.current = null;
        dispatch({ type: 'firstTurnReveal', reveal: null });
        // `update-turn` may arrive while the reveal hides the turn indicator.
        // After the reveal, show the latest turn received from the server.
        dispatch({
          type: 'patchGame',
          patch: {
            currentTurnSeatId: gameEventStateRef.current.currentTurnSeatId,
          },
        });
      },
    }),
    [
      announceProfileUpdate,
      changePlayerTeam,
      clearFeedback,
      createRoom,
      currentSeatId,
      declareBlow,
      fillWithCOM,
      isHost,
      joinRoom,
      leaveRoom,
      passBlow,
      playCard,
      reportChombo,
      setupChomboScenario,
      declareOpen,
      playCardSelectionSound,
      playCancelSound,
      playHandReorderSound,
      playChomboCue,
      refreshRooms,
      removePlayer,
      replaceWithCOM,
      resumeRoom,
      revealBrokenHand,
      selectBaseSuit,
      selectNegri,
      shuffleTeams,
      startGame,
      prepareRematch,
      confirmRoundResults,
      state,
      updateTeamNames,
      updateComPersonality,
      watchRoom,
    ],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame() {
  const value = useContext(GameContext);
  if (!value) {
    throw new Error('useGame must be used inside GameProvider');
  }

  return value;
}
