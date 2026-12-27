import { parentPort } from 'node:worker_threads';
import { createSimulatorServices } from '../../domain/com/arena';
import { SearchComStrategy } from '../../domain/com/search-strategy';
import type { DomainPlayer } from '../../types/game.types';
import { ComStrategyService } from '../com-strategy.service';
import { DEFAULT_SEARCH_TIME_MS } from './com-search-time';
import type {
  ComSearchChoice,
  ComSearchReply,
  ComSearchRequest,
} from './com-search.protocol';

/** Time kept back from the caller's deadline for posting the answer. */
const REPLY_MARGIN_MS = 50;

const services = createSimulatorServices();
const rollout = new ComStrategyService(
  services.cardService,
  services.playService,
  services.blowService,
);

function decide(request: ComSearchRequest): ComSearchChoice {
  const now = Date.now();
  const timeMs = Math.min(
    request.timeMs,
    Math.max(DEFAULT_SEARCH_TIME_MS, request.wantedBy - now - REPLY_MARGIN_MS),
    request.deadline - now - REPLY_MARGIN_MS,
  );
  if (timeMs <= 0) throw new Error('COM search request expired in the queue');
  const player = request.state.players.find(
    (candidate) => candidate.seatId === request.seatId,
  );
  if (!player) throw new Error(`Seat ${request.seatId} is not in the game`);
  const strategy = new SearchComStrategy(
    { ...services, rollout },
    {
      timeMs,
      mode: request.mode,
      seed: request.seed,
      personality: request.personality,
    },
  );
  const choice = choose(strategy, request, player);
  return { ...choice, samples: strategy.samplesScored };
}

function choose(
  strategy: SearchComStrategy,
  { kind, state }: ComSearchRequest,
  player: DomainPlayer,
): Omit<ComSearchChoice, 'samples'> {
  switch (kind) {
    case 'play':
      return strategy.choosePlay(state, player);
    case 'base-suit':
      return strategy.searchBaseSuit(state, player);
    case 'blow':
      return strategy.chooseBlow(state, player);
  }
}

parentPort?.on('message', (request: ComSearchRequest) => {
  let reply: ComSearchReply;
  try {
    reply = { id: request.id, value: decide(request) };
  } catch (error) {
    reply = {
      id: request.id,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  parentPort?.postMessage(reply);
});
