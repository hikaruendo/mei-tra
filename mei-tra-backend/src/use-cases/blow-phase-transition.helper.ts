import { PLAY_PHASE_REVEAL_DELAY_MS } from '@contracts/game';
import type { UpdatePhasePayload } from '@contracts/game';
import { GameState } from '../types/game.types';
import { Room } from '../types/room.types';
import { GameStateService } from '../services/game-state.service';
import { IBlowService } from '../services/interfaces/blow-service.interface';
import { ICardService } from '../services/interfaces/card-service.interface';
import { IGameEventLogService } from '../services/interfaces/game-event-log.service.interface';
import {
  buildPlayerSyncEvents,
  buildRevealAgariEvents,
  resolveTransportPlayers,
} from './helpers/player-resolution.helper';
import { GatewayEvent } from './interfaces/gateway-event.interface';
import { asSeatId } from '../types/identity.types';
import { setCurrentSeat } from '../domain/current-turn';
import { toBlowDeclarationContract } from '../adapters/game-contract-adapters';

export interface TransitionResult {
  events: GatewayEvent[];
  delayedEvents: GatewayEvent[];
}

interface TransitionParams {
  roomId: string;
  roomGameState: GameStateService;
  room?: Room | null;
  state: GameState;
  blowService: IBlowService;
  cardService: ICardService;
  gameEventLogService?: IGameEventLogService;
}

export async function transitionToPlayPhase({
  roomId,
  roomGameState,
  room,
  state,
  blowService,
  cardService,
  gameEventLogService,
}: TransitionParams): Promise<TransitionResult> {
  const highestDeclaration = blowService.findHighestDeclaration(
    state.blowState.declarations,
  );
  const winningPlayer = state.players.find(
    (p) => p.seatId === highestDeclaration.seatId,
  );

  if (!winningPlayer) {
    return { events: [], delayedEvents: [] };
  }

  if (state.agari) {
    winningPlayer.hand.push(state.agari);
  }
  winningPlayer.hand.sort((a, b) => cardService.compareCards(a, b));

  roomGameState.transitionPhase('play');
  const nextState = roomGameState.getState();

  nextState.blowState.currentTrump = highestDeclaration.trumpType;
  setCurrentSeat(nextState, winningPlayer.seatId);
  // The field was created before the blow, so it names a seat picked without
  // knowing who would win the declaration and lead the first card.
  if (nextState.playState?.currentField) {
    nextState.playState.currentField.dealerSeatId = winningPlayer.seatId;
  }

  const updatePhasePayload: UpdatePhasePayload = {
    phase: 'play',
    scores: nextState.teamScores,
    winner: winningPlayer.team,
    currentHighestDeclaration: nextState.blowState.currentHighestDeclaration
      ? toBlowDeclarationContract(nextState.blowState.currentHighestDeclaration)
      : null,
  };

  // The whole transition is held for one beat. The player sync goes with it:
  // its payload is a snapshot taken here and already carries the agari the
  // winner just picked up, so sending it now would grow their hand by a card
  // three seconds before the reveal that names it — with no trump, no agari
  // and no negri prompt on screen to explain where it came from. The callers
  // already broadcast the pre-agari hands immediately, so nothing is lost by
  // waiting. Ordered so the hand lands before the reveal reads from it.
  const delayedEvents: GatewayEvent[] = buildPlayerSyncEvents(
    roomGameState,
    roomId,
    nextState.players,
    { room },
  ).map((event) => ({ ...event, delayMs: PLAY_PHASE_REVEAL_DELAY_MS }));

  if (state.agari) {
    const winningTransportPlayer = resolveTransportPlayers(
      roomGameState,
      [winningPlayer],
      { roomPlayers: room?.players },
    )[0];
    delayedEvents.push(
      ...buildRevealAgariEvents(roomId, winningTransportPlayer, state.agari, {
        delayMs: PLAY_PHASE_REVEAL_DELAY_MS,
      }),
    );
  }

  delayedEvents.push(
    {
      scope: 'room',
      roomId,
      event: 'update-turn',
      payload: asSeatId(winningPlayer.seatId),
      delayMs: PLAY_PHASE_REVEAL_DELAY_MS,
    },
    {
      scope: 'room',
      roomId,
      event: 'update-phase',
      payload: updatePhasePayload,
      delayMs: PLAY_PHASE_REVEAL_DELAY_MS,
    },
  );

  await gameEventLogService?.log({
    roomId,
    actionType: 'play_phase_started',
    actorSeatId: asSeatId(winningPlayer.seatId),
    state: nextState,
    actionData: {
      currentHighestDeclaration: nextState.blowState.currentHighestDeclaration,
      currentTrump: nextState.blowState.currentTrump,
      winnerSeatId: winningPlayer.seatId,
    },
  });

  await roomGameState.saveState();

  return {
    events: [],
    delayedEvents,
  };
}
