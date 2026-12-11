import { parentPort } from 'node:worker_threads';
import { createSimulatorServices } from '../../domain/com/arena';
import { SearchComStrategy } from '../../domain/com/search-strategy';
import { ComStrategyService } from '../com-strategy.service';
import type { ComSearchReply, ComSearchRequest } from './com-search.protocol';

const services = createSimulatorServices();
const rollout = new ComStrategyService(
  services.cardService,
  services.playService,
  services.blowService,
);

function decide(request: ComSearchRequest): string {
  const player = request.state.players.find(
    (candidate) => candidate.seatId === request.seatId,
  );
  if (!player) throw new Error(`Seat ${request.seatId} is not in the game`);
  const strategy = new SearchComStrategy(
    { ...services, rollout },
    { timeMs: request.timeMs, mode: request.mode, seed: request.seed },
  );
  return request.kind === 'play'
    ? strategy.choosePlayCard(request.state, player)
    : strategy.chooseBaseSuit(request.state, player);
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
