import { parentPort } from 'node:worker_threads';
import { createSimulatorServices } from '../../domain/com/arena';
import { SearchComStrategy } from '../../domain/com/search-strategy';
import { ComStrategyService } from '../com-strategy.service';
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
  const timeMs = Math.min(
    request.timeMs,
    request.deadline - Date.now() - REPLY_MARGIN_MS,
  );
  if (timeMs <= 0) throw new Error('COM search request expired in the queue');
  const player = request.state.players.find(
    (candidate) => candidate.seatId === request.seatId,
  );
  if (!player) throw new Error(`Seat ${request.seatId} is not in the game`);
  const strategy = new SearchComStrategy(
    { ...services, rollout },
    { timeMs, mode: request.mode, seed: request.seed },
  );
  switch (request.kind) {
    case 'play':
      return strategy.choosePlay(request.state, player);
    case 'base-suit':
      return strategy.searchBaseSuit(request.state, player);
    case 'blow':
      return strategy.chooseBlow(request.state, player);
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
