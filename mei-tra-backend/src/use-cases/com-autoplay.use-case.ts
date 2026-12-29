import type { ComPersonalityChoices } from '@contracts/room';
import {
  COM_DECISION_SOURCE,
  recordDecision,
  SEARCH_COM_DECISION_SOURCE,
  STRONG_RULE_COM_DECISION_SOURCE,
} from '../domain/game-decision';
import { allowsRoomAction } from '../domain/room-lifecycle';
import { Injectable, Inject, Logger, Optional } from '@nestjs/common';
import {
  IComAutoPlayUseCase,
  ComAutoPlayRequest,
  ComAutoPlayResponse,
  PrepareComTurnRequest,
} from './interfaces/com-autoplay-use-case.interface';
import { IRoomService } from '../services/interfaces/room-service.interface';
import { IComPlayerService } from '../services/interfaces/com-player-service.interface';
import { IComStrategyService } from '../services/interfaces/com-strategy-service.interface';
import {
  IPlayCardUseCase,
  PlayCardResponse,
} from './interfaces/play-card.use-case.interface';
import {
  DeclareBlowResponse,
  IDeclareBlowUseCase,
} from './interfaces/declare-blow.use-case.interface';
import {
  IPassBlowUseCase,
  PassBlowResponse,
} from './interfaces/pass-blow.use-case.interface';
import {
  ISelectNegriUseCase,
  SelectNegriResponse,
} from './interfaces/select-negri.use-case.interface';
import { IRevealBrokenHandUseCase } from './interfaces/reveal-broken-hand.use-case.interface';
import { transitionToPlayPhase } from './blow-phase-transition.helper';
import { countPlayersActedInBlow } from './helpers/blow-action.helper';
import { resolveCurrentSeatId } from '../domain/current-turn';
import { awaitsBaseSuitFrom } from '../domain/base-suit';
import { IBlowService } from '../services/interfaces/blow-service.interface';
import { ICardService } from '../services/interfaces/card-service.interface';
import { IPlayService } from '../services/interfaces/play-service.interface';
import { IGameEventLogService } from '../services/interfaces/game-event-log.service.interface';
import {
  ComDecisionSource,
  DomainPlayer,
  Field,
  GameState,
} from '../types/game.types';
import { GameStateService } from '../services/game-state.service';
import { GatewayEvent } from './interfaces/gateway-event.interface';
import { CompleteFieldTrigger } from './interfaces/play-card.use-case.interface';
import {
  hasPlayerDeclaredInBlow,
  hasPlayerPassedInBlow,
} from './helpers/blow-action.helper';
import {
  canRevealFourJacksAfterAgari,
  getBrokenHandRevealPendingError,
} from './helpers/broken-hand.helper';
import {
  COM_HOST_ROUND_CONFIRM_DELAY_MS,
  startNextRound,
} from './helpers/round-completion.helper';
import { isHostSeatPlayedByCom } from '../domain/host-election';
import { isWaitingForAbsentOwner } from '../domain/absent-owner';
import { GameMode, Room } from '../types/room.types';
import { ComSearchService } from '../services/com-search/com-search.service';
import {
  comStrengthInPlay,
  isComSearchEnabled,
} from '../domain/com/com-strength';
import { stateAfterFieldSettles } from '../domain/com/next-lead';
import { chooseStrongNegri } from '../domain/com/strong-negri';

const BASE_SUITS = ['♠', '♥', '♦', '♣'];

/** The search COM only when the search itself chose the move. */
function decisionSource(searched: boolean | undefined): ComDecisionSource {
  return searched ? SEARCH_COM_DECISION_SOURCE : COM_DECISION_SOURCE;
}

/** The seat won the declaration and has not set its negri aside yet. */
function needsNegri(state: GameState, player: DomainPlayer): boolean {
  return (
    state.playState?.negriCard == null &&
    state.blowState.currentHighestDeclaration?.seatId === player.seatId
  );
}

function waitsForAbsentOwner(
  room: Room | null,
  gameState: GameStateService,
): boolean {
  return (
    !!room &&
    isWaitingForAbsentOwner(room.players, (seatId) =>
      Boolean(gameState.getPlayerConnectionState(seatId)?.socketId),
    )
  );
}

type ResponseWithDelayed<T> = T & {
  delayedEvents?: GatewayEvent[];
  completeFieldTrigger?: CompleteFieldTrigger;
};

@Injectable()
export class ComAutoPlayUseCase implements IComAutoPlayUseCase {
  private readonly logger = new Logger(ComAutoPlayUseCase.name);

  constructor(
    @Inject('IRoomService')
    private readonly roomService: IRoomService,
    @Inject('IComPlayerService')
    private readonly comPlayerService: IComPlayerService,
    @Inject('IComStrategyService')
    private readonly comStrategyService: IComStrategyService,
    @Inject('IPlayCardUseCase')
    private readonly playCardUseCase: IPlayCardUseCase,
    @Inject('IDeclareBlowUseCase')
    private readonly declareBlowUseCase: IDeclareBlowUseCase,
    @Inject('IPassBlowUseCase')
    private readonly passBlowUseCase: IPassBlowUseCase,
    @Inject('IBlowService')
    private readonly blowService: IBlowService,
    @Inject('ICardService')
    private readonly cardService: ICardService,
    @Inject('ISelectNegriUseCase')
    private readonly selectNegriUseCase: ISelectNegriUseCase,
    @Inject('IRevealBrokenHandUseCase')
    private readonly revealBrokenHandUseCase: IRevealBrokenHandUseCase,
    @Optional()
    @Inject('IGameEventLogService')
    private readonly gameEventLogService?: IGameEventLogService,
    @Optional()
    private readonly comSearchService?: ComSearchService,
    @Optional()
    @Inject('IPlayService')
    private readonly playService?: IPlayService,
  ) {}

  async prepare({ roomId, waitMs }: PrepareComTurnRequest): Promise<void> {
    const service = this.comSearchService;
    if (!service || !isComSearchEnabled()) return;
    const turnAt = Date.now() + waitMs;
    const gameState = await this.roomService.getRoomGameState(roomId);
    const current = gameState.getState();
    const state =
      (this.playService && stateAfterFieldSettles(current, this.playService)) ||
      current;
    if (state.gameOver || state.pendingBrokenHandReveal) return;
    const player = state.players.find(
      (candidate) => candidate.seatId === state.currentSeatId,
    );
    if (
      !player ||
      player.hand.length === 0 ||
      !this.comPlayerService.isComPlayer(player)
    ) {
      return;
    }
    const phase = state.gamePhase;
    if (phase !== 'blow' && phase !== 'play') return;
    if (phase === 'blow' && player.hasRequiredBroken) return;
    if (
      phase === 'play' &&
      (needsNegri(state, player) ||
        awaitsBaseSuitFrom(state.playState?.currentField, player.seatId))
    ) {
      return;
    }

    const room = await this.roomService.getRoom(roomId);
    if (comStrengthInPlay(room?.settings.comStrength) !== 'strong') return;
    if (waitsForAbsentOwner(room, gameState)) return;
    service.prepare(
      phase,
      state,
      player.seatId,
      room?.settings.gameMode ?? 'normal',
      Math.max(0, turnAt - Date.now()),
      room?.settings.comPersonalities,
    );
  }

  /**
   * The search's answer for a つよい room, or null when the room plays the
   * rule move: a ふつう room, the switch off, or the search failing.
   */
  private async search<T extends { searched: boolean }>(
    room: Room | null,
    run: (
      service: ComSearchService,
      mode: GameMode,
      personalities?: ComPersonalityChoices,
    ) => Promise<T>,
    isUsable: (choice: T) => boolean,
  ): Promise<T | null> {
    const service = this.comSearchService;
    if (
      !service ||
      comStrengthInPlay(room?.settings.comStrength) !== 'strong'
    ) {
      return null;
    }
    try {
      const choice = await run(
        service,
        room?.settings.gameMode ?? 'normal',
        room?.settings.comPersonalities,
      );
      if (isUsable(choice)) return choice;
      this.logger.warn(
        `COM search chose ${JSON.stringify(choice)}, which is not playable`,
      );
    } catch (error) {
      this.warnSearchFailed(error);
    }
    return null;
  }

  private warnSearchFailed(error: unknown): void {
    this.logger.warn(
      `COM search failed, playing the rule move: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  // Skipping a human's turn is normal, so this stays quiet unless nobody can act:
  // auto-play declines (not a COM) AND the turn holder has no live socket. That
  // combination is a stalled table, and it is otherwise completely silent.
  private warnIfTurnIsUnplayable(
    roomId: string,
    gameState: GameStateService,
    currentPlayer: DomainPlayer | null,
  ): void {
    const state = gameState.getState();
    if (state.gamePhase !== 'play' && state.gamePhase !== 'blow') {
      return;
    }

    if (!currentPlayer) {
      this.logger.warn(
        `Turn unplayable in room ${roomId}: no current player resolved ` +
          `(currentSeatId=${resolveCurrentSeatId(state) ?? 'null'}, ` +
          `roster=[${state.players.map((player) => player.seatId).join(', ')}])`,
      );
      return;
    }

    const isConnected = Boolean(
      gameState.getPlayerConnectionState(currentPlayer.seatId)?.socketId,
    );
    if (isConnected) {
      return;
    }

    this.logger.warn(
      `Turn unplayable in room ${roomId}: auto-play skipped non-COM player ` +
        `${currentPlayer.seatId} which has no live socket ` +
        `(phase=${state.gamePhase}, currentSeatId=${resolveCurrentSeatId(state) ?? 'null'}, ` +
        `isCOM=${String(currentPlayer.isCOM)})`,
    );
  }

  async execute(request: ComAutoPlayRequest): Promise<ComAutoPlayResponse> {
    const { roomId } = request;

    try {
      // 1. ゲーム状態取得
      const gameState = await this.roomService.getRoomGameState(roomId);
      // The turn can still point at a COM after a chombo report ends the game.
      if (gameState.getState().gameOver) {
        return { success: true, events: [], shouldContinue: false };
      }
      if (getBrokenHandRevealPendingError(gameState.getState())) {
        return { success: true, events: [], shouldContinue: false };
      }
      const room = await this.roomService.getRoom(roomId);
      if (waitsForAbsentOwner(room, gameState)) {
        return { success: true, events: [], shouldContinue: false };
      }
      if (gameState.getState().gamePhase === 'round-end') {
        return await this.confirmRoundForComHost(roomId, room, gameState);
      }

      const currentPlayer = gameState.getCurrentPlayer();

      // Four jacks completed by the agari must be redealt. Only a player in pro
      // mode is left to call it, because staying silent there is a chombo.
      if (
        currentPlayer &&
        canRevealFourJacksAfterAgari(gameState.getState(), currentPlayer) &&
        (room?.settings.gameMode !== 'pro' ||
          this.comPlayerService.isComPlayer(currentPlayer))
      ) {
        return await this.revealRequiredBrokenHand(roomId, currentPlayer);
      }

      // 2. COMプレイヤーでなければスキップ
      if (!currentPlayer || !this.comPlayerService.isComPlayer(currentPlayer)) {
        this.warnIfTurnIsUnplayable(roomId, gameState, currentPlayer);
        return { success: true, events: [], shouldContinue: false };
      }

      // 3. フェーズに応じた処理
      const phase = gameState.getState().gamePhase;

      if (phase === 'play') {
        return await this.handleComPlayPhase(
          roomId,
          currentPlayer,
          gameState,
          room,
        );
      } else if (phase === 'blow') {
        if (currentPlayer.hasRequiredBroken) {
          return await this.revealRequiredBrokenHand(roomId, currentPlayer);
        }

        return await this.handleComBlowPhase(
          roomId,
          currentPlayer,
          gameState,
          room,
        );
      }

      return { success: true, events: [], shouldContinue: false };
    } catch (error) {
      return {
        success: false,
        events: [],
        shouldContinue: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  // Round results wait for the host. A COM host confirms them itself, after
  // leaving the settlement up for spectators; a game waiting for an absent
  // owner never gets this far.
  private async confirmRoundForComHost(
    roomId: string,
    room: Room | null,
    gameState: GameStateService,
  ): Promise<ComAutoPlayResponse> {
    if (
      !room ||
      !allowsRoomAction(room, 'run-game') ||
      !isHostSeatPlayedByCom(room) ||
      gameState.getState().roundSettlement?.scorePending
    ) {
      return { success: true, events: [], shouldContinue: false };
    }

    const events = await startNextRound(
      roomId,
      gameState,
      gameState.getState(),
      room,
      this.gameEventLogService,
    );
    return {
      success: true,
      events: [],
      delayedEvents: events.map((event) => ({
        ...event,
        delayMs: Math.max(event.delayMs ?? 0, COM_HOST_ROUND_CONFIRM_DELAY_MS),
      })),
      shouldContinue: false,
    };
  }

  private async handleComPlayPhase(
    roomId: string,
    comPlayer: DomainPlayer,
    gameState: GameStateService,
    room: Room | null,
  ): Promise<ComAutoPlayResponse> {
    const state = gameState.getState();

    // The Joker is already on the table when a COM takes over from a player who
    // left before naming its suit; the seat has no second card to play.
    if (awaitsBaseSuitFrom(state.playState?.currentField, comPlayer.seatId)) {
      const events = await this.chooseBaseSuitForLedJoker(
        roomId,
        comPlayer,
        gameState,
        room,
        state.playState.currentField,
      );
      const nextPlayer = gameState.getCurrentPlayer();
      return {
        success: true,
        events,
        shouldContinue:
          !!nextPlayer && this.comPlayerService.isComPlayer(nextPlayer),
      };
    }

    if (needsNegri(state, comPlayer)) {
      const isStrong =
        comStrengthInPlay(room?.settings.comStrength) === 'strong';
      const negriCard = isStrong
        ? chooseStrongNegri(
            state,
            comPlayer,
            this.comStrategyService,
            this.cardService,
          )
        : this.comStrategyService.chooseNegriCard(state, comPlayer);

      if (!negriCard) {
        return {
          success: false,
          events: [],
          shouldContinue: false,
          error: 'COM has no card available to select as Negri',
        };
      }

      const negriResult: SelectNegriResponse =
        await this.selectNegriUseCase.execute({
          roomId,
          actorId: comPlayer.seatId,
          card: negriCard,
          comDecisionSource: isStrong
            ? STRONG_RULE_COM_DECISION_SOURCE
            : COM_DECISION_SOURCE,
        });

      const negriEvents = negriResult.events ?? [];
      const nextPlayer = gameState.getCurrentPlayer();
      const shouldContinue =
        negriResult.success &&
        !!nextPlayer &&
        this.comPlayerService.isComPlayer(nextPlayer);

      return {
        success: negriResult.success,
        events: negriEvents,
        shouldContinue,
        error: negriResult.error,
      };
    }

    const searchedPlay = await this.search(
      room,
      (service, mode, personalities) =>
        service.choosePlay(state, comPlayer.seatId, mode, personalities),
      (choice) => comPlayer.hand.includes(choice.card),
    );
    const bestCard =
      searchedPlay?.card ??
      this.comStrategyService.choosePlayCard(state, comPlayer);

    const result: PlayCardResponse = await this.playCardUseCase.execute({
      roomId,
      actorId: comPlayer.seatId,
      card: bestCard,
      comDecisionSource: decisionSource(searchedPlay?.searched),
    });

    const playResult = result as ResponseWithDelayed<PlayCardResponse>;
    const events: GatewayEvent[] = [...(playResult.events ?? [])];
    const delayedEvents: GatewayEvent[] = [...(playResult.delayedEvents ?? [])];
    const { completeFieldTrigger } = playResult;

    const updatedField = gameState.getState().playState?.currentField;
    if (result.success && awaitsBaseSuitFrom(updatedField, comPlayer.seatId)) {
      events.push(
        ...(await this.chooseBaseSuitForLedJoker(
          roomId,
          comPlayer,
          gameState,
          room,
          updatedField,
          searchedPlay,
        )),
      );
    }

    const nextPlayer = gameState.getCurrentPlayer();
    // Continue from the persisted turn owner instead of trusting only emitted
    // events; this keeps autoplay alive even when a use-case emits no turn event.
    const shouldContinue =
      !completeFieldTrigger &&
      result.success &&
      !!nextPlayer &&
      this.comPlayerService.isComPlayer(nextPlayer);

    return {
      success: result.success,
      events,
      delayedEvents,
      completeFieldTrigger,
      shouldContinue,
      error: result.error,
    };
  }

  /** Names the suit of the Joker the COM's seat led and passes the turn on. */
  private async chooseBaseSuitForLedJoker(
    roomId: string,
    comPlayer: DomainPlayer,
    gameState: GameStateService,
    room: Room | null,
    field: Field,
    searchedPlay?: { baseSuit?: string; searched: boolean } | null,
  ): Promise<GatewayEvent[]> {
    const state = gameState.getState();
    // The play search scored the Joker with a base suit; keep that suit.
    const searchedSuit = searchedPlay?.baseSuit
      ? { baseSuit: searchedPlay.baseSuit, searched: searchedPlay.searched }
      : await this.search(
          room,
          (service, mode, personalities) =>
            service.chooseBaseSuit(
              state,
              comPlayer.seatId,
              mode,
              personalities,
            ),
          (choice) => BASE_SUITS.includes(choice.baseSuit),
        );
    field.baseSuit =
      searchedSuit?.baseSuit ??
      this.comStrategyService.chooseBaseSuit(state, comPlayer);
    recordDecision(
      state,
      comPlayer,
      { kind: 'base-suit', baseSuit: field.baseSuit },
      decisionSource(searchedSuit?.searched),
    );

    const events: GatewayEvent[] = [
      { scope: 'room', roomId, event: 'field-updated', payload: field },
    ];

    gameState.nextTurn();
    const nextPlayer = gameState.getCurrentPlayer();
    if (nextPlayer) {
      events.push({
        scope: 'room',
        roomId,
        event: 'update-turn',
        payload: nextPlayer.seatId,
      });
    }

    await gameState.saveState();
    return events;
  }

  private async handleComBlowPhase(
    roomId: string,
    comPlayer: DomainPlayer,
    gameState: GameStateService,
    room: Room | null,
  ): Promise<ComAutoPlayResponse> {
    const stateBefore = gameState.getState();
    const searchedBlow = await this.search(
      room,
      (service, mode, personalities) =>
        service.chooseBlow(stateBefore, comPlayer.seatId, mode, personalities),
      ({ action }) =>
        action.type !== 'declare' ||
        this.blowService.isValidDeclaration(
          action.declaration,
          stateBefore.blowState.currentHighestDeclaration,
        ),
    );
    const action =
      searchedBlow?.action ??
      this.comStrategyService.chooseBlowAction(stateBefore, comPlayer);
    const comDecisionSource = decisionSource(searchedBlow?.searched);

    if (action.type === 'skip') {
      // The seat already declared, so the rules leave it no action. Move the
      // turn on instead of submitting one that will be rejected — retrying a
      // forbidden action is what previously wedged the table.
      return this.advanceBlowTurnPastActedPlayer(roomId, comPlayer, gameState);
    }

    const result: PassBlowResponse | DeclareBlowResponse =
      action.type === 'declare'
        ? await this.declareBlowUseCase.execute({
            roomId,
            actorId: comPlayer.seatId,
            declaration: action.declaration,
            comDecisionSource,
          })
        : await this.passBlowUseCase.execute({
            roomId,
            actorId: comPlayer.seatId,
            comDecisionSource,
          });

    const { events = [], delayedEvents = [] } =
      result as ResponseWithDelayed<PassBlowResponse>;

    const nextPlayer = gameState.getCurrentPlayer();
    const state = gameState.getState();
    const shouldContinue =
      state.gamePhase === 'blow' &&
      !!nextPlayer &&
      this.comPlayerService.isComPlayer(nextPlayer);

    return {
      success: result.success,
      events,
      delayedEvents,
      shouldContinue,
      error: result.error,
    };
  }

  /**
   * Advances the blow turn past a seat that has already acted, mirroring the
   * skip loop in declare-blow/pass-blow, and emits the resulting turn.
   */
  private async advanceBlowTurnPastActedPlayer(
    roomId: string,
    comPlayer: DomainPlayer,
    gameState: GameStateService,
  ): Promise<ComAutoPlayResponse> {
    const state = gameState.getState();

    // Everyone has acted, so there is no turn to move to — the blow phase is
    // over and simply never transitioned. This is reachable because the
    // all-acted check lives inside declare-blow/pass-blow, and a COM
    // replacement changes the roster without either of them running.
    if (
      countPlayersActedInBlow(state.players, state.blowState) >=
      state.players.length
    ) {
      this.logger.warn(
        `Blow phase in room ${roomId} had all players acted but never transitioned; completing it`,
      );

      const room = await this.roomService.getRoom(roomId);
      if (!room) {
        return {
          success: false,
          events: [],
          shouldContinue: false,
          error: 'Room not found',
        };
      }

      const transition = await transitionToPlayPhase({
        roomId,
        roomGameState: gameState,
        room,
        state,
        blowService: this.blowService,
        gameEventLogService: this.gameEventLogService,
      });

      return {
        success: true,
        events: transition.events,
        delayedEvents: transition.delayedEvents,
        shouldContinue: false,
      };
    }

    this.logger.warn(
      `Blow turn sat on ${comPlayer.seatId} in room ${roomId}, which has already declared; advancing the turn`,
    );

    const maxAttempts = state.players.length;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      gameState.nextTurn();
      const candidate = gameState.getCurrentPlayer();
      if (!candidate) break;

      const acted =
        hasPlayerDeclaredInBlow(state.blowState, candidate.seatId) ||
        hasPlayerPassedInBlow(state.blowState, candidate);
      if (!acted) break;
    }

    await gameState.saveState();

    const nextPlayer = gameState.getCurrentPlayer();
    const events: GatewayEvent[] = nextPlayer
      ? [
          {
            scope: 'room',
            roomId,
            event: 'update-turn',
            payload: nextPlayer.seatId,
          },
        ]
      : [];

    return {
      success: true,
      events,
      shouldContinue:
        !!nextPlayer && this.comPlayerService.isComPlayer(nextPlayer),
    };
  }

  private async revealRequiredBrokenHand(
    roomId: string,
    player: DomainPlayer,
  ): Promise<ComAutoPlayResponse> {
    const preparation = await this.revealBrokenHandUseCase.prepare({
      roomId,
      actorId: player.seatId,
      seatId: player.seatId,
    });

    if (!preparation.success || !preparation.followUp) {
      return {
        success: false,
        events: [],
        shouldContinue: false,
        error: preparation.error ?? 'Failed to prepare COM broken hand reveal',
      };
    }

    return {
      success: true,
      events: preparation.events ?? [],
      // The redeal itself waits out the reveal delay, as it does after a
      // player reveals. Redealing now and only delaying the events would show
      // the table the next deal while claiming the old hand is still up.
      brokenHandRevealTrigger: {
        followUp: preparation.followUp,
        delayMs: preparation.delayMs ?? 0,
      },
      // Whose turn it is can only be read after the redeal, so the caller
      // continues from there.
      shouldContinue: false,
    };
  }
}
