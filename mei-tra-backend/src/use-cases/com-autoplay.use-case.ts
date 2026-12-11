import {
  COM_DECISION_SOURCE,
  recordDecision,
  SEARCH_COM_DECISION_SOURCE,
} from '../domain/game-decision';
import { allowsRoomAction } from '../domain/room-lifecycle';
import { Injectable, Inject, Logger, Optional } from '@nestjs/common';
import {
  IComAutoPlayUseCase,
  ComAutoPlayRequest,
  ComAutoPlayResponse,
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
import { IBlowService } from '../services/interfaces/blow-service.interface';
import { ICardService } from '../services/interfaces/card-service.interface';
import { IGameEventLogService } from '../services/interfaces/game-event-log.service.interface';
import { DomainPlayer, GameState } from '../types/game.types';
import { GameStateService } from '../services/game-state.service';
import { GatewayEvent } from './interfaces/gateway-event.interface';
import { CompleteFieldTrigger } from './interfaces/play-card.use-case.interface';
import {
  hasPlayerDeclaredInBlow,
  hasPlayerPassedInBlow,
} from './helpers/blow-action.helper';
import { getBrokenHandRevealPendingError } from './helpers/broken-hand.helper';
import {
  COM_HOST_ROUND_CONFIRM_DELAY_MS,
  startNextRound,
} from './helpers/round-completion.helper';
import { isHostSeatPlayedByCom } from '../domain/host-election';
import { isWaitingForAbsentOwner } from '../domain/absent-owner';
import { Room } from '../types/room.types';
import { ComSearchService } from '../services/com-search/com-search.service';

const BASE_SUITS = ['♠', '♥', '♦', '♣'];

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
  ) {}

  /** The つよい COM searches only while the server switch COM_SEARCH_ENABLED is 'true'. */
  private searchFor(room: Room | null): ComSearchService | null {
    if (
      process.env.COM_SEARCH_ENABLED !== 'true' ||
      room?.settings.comLevel !== 'strong'
    ) {
      return null;
    }
    return this.comSearchService ?? null;
  }

  /** The searched play, or null when this room plays the rule move. */
  private async searchPlay(
    room: Room | null,
    state: GameState,
    comPlayer: DomainPlayer,
  ): Promise<{ card: string; baseSuit?: string } | null> {
    const service = this.searchFor(room);
    if (!service) return null;
    try {
      const choice = await service.choosePlay(
        state,
        comPlayer.seatId,
        room?.settings.gameMode ?? 'normal',
      );
      if (comPlayer.hand.includes(choice.card)) return choice;
      this.logger.warn(`COM search chose ${choice.card}, which is not in hand`);
    } catch (error) {
      this.warnSearchFailed(error);
    }
    return null;
  }

  /** The searched Joker base suit, or null when this room plays the rule move. */
  private async searchBaseSuit(
    room: Room | null,
    state: GameState,
    comPlayer: DomainPlayer,
  ): Promise<string | null> {
    const service = this.searchFor(room);
    if (!service) return null;
    try {
      const suit = await service.chooseBaseSuit(
        state,
        comPlayer.seatId,
        room?.settings.gameMode ?? 'normal',
      );
      if (BASE_SUITS.includes(suit)) return suit;
      this.logger.warn(`COM search chose base suit ${suit}`);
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
      if (await getBrokenHandRevealPendingError(gameState)) {
        return { success: true, events: [], shouldContinue: false };
      }
      const room = await this.roomService.getRoom(roomId);
      if (
        room &&
        isWaitingForAbsentOwner(room.players, (seatId) =>
          Boolean(gameState.getPlayerConnectionState(seatId)?.socketId),
        )
      ) {
        return { success: true, events: [], shouldContinue: false };
      }
      if (gameState.getState().gamePhase === 'round-end') {
        return await this.confirmRoundForComHost(roomId, room, gameState);
      }

      const currentPlayer = gameState.getCurrentPlayer();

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
          return await this.handleComRequiredBrokenHand(roomId, currentPlayer);
        }

        return await this.handleComBlowPhase(roomId, currentPlayer, gameState);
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

    if (
      state.playState?.negriCard == null &&
      state.blowState.currentHighestDeclaration?.seatId === comPlayer.seatId
    ) {
      const negriCard = this.comStrategyService.chooseNegriCard(
        state,
        comPlayer,
      );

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

    const searchedPlay = await this.searchPlay(room, state, comPlayer);
    const bestCard =
      searchedPlay?.card ??
      this.comStrategyService.choosePlayCard(state, comPlayer);

    const result: PlayCardResponse = await this.playCardUseCase.execute({
      roomId,
      actorId: comPlayer.seatId,
      card: bestCard,
      comDecisionSource: searchedPlay
        ? SEARCH_COM_DECISION_SOURCE
        : COM_DECISION_SOURCE,
    });

    const playResult = result as ResponseWithDelayed<PlayCardResponse>;
    const events: GatewayEvent[] = [...(playResult.events ?? [])];
    const delayedEvents: GatewayEvent[] = [...(playResult.delayedEvents ?? [])];
    const { completeFieldTrigger } = playResult;

    const updatedState = gameState.getState();
    const updatedField = updatedState.playState?.currentField ?? null;
    if (
      result.success &&
      updatedField &&
      updatedField.baseCard === 'JOKER' &&
      !updatedField.baseSuit &&
      updatedField.dealerSeatId === comPlayer.seatId
    ) {
      // The play search scored the Joker with a base suit; keep that suit.
      const searchedSuit =
        searchedPlay?.baseSuit ??
        (await this.searchBaseSuit(room, updatedState, comPlayer));
      updatedField.baseSuit =
        searchedSuit ??
        this.comStrategyService.chooseBaseSuit(updatedState, comPlayer);
      recordDecision(
        updatedState,
        comPlayer,
        { kind: 'base-suit', baseSuit: updatedField.baseSuit },
        searchedSuit ? SEARCH_COM_DECISION_SOURCE : COM_DECISION_SOURCE,
      );

      events.push({
        scope: 'room',
        roomId,
        event: 'field-updated',
        payload: updatedField,
      });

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

  private async handleComBlowPhase(
    roomId: string,
    comPlayer: DomainPlayer,
    gameState: GameStateService,
  ): Promise<ComAutoPlayResponse> {
    const action = this.comStrategyService.chooseBlowAction(
      gameState.getState(),
      comPlayer,
    );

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
          })
        : await this.passBlowUseCase.execute({
            roomId,
            actorId: comPlayer.seatId,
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
        cardService: this.cardService,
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

  private async handleComRequiredBrokenHand(
    roomId: string,
    comPlayer: DomainPlayer,
  ): Promise<ComAutoPlayResponse> {
    const preparation = await this.revealBrokenHandUseCase.prepare({
      roomId,
      actorId: comPlayer.seatId,
      seatId: comPlayer.seatId,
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
