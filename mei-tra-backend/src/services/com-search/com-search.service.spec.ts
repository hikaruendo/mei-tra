import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { createSimulatorServices } from '../../domain/com/arena';
import { FULL_DECK } from '../../domain/com/deck';
import { seededRandom, shuffled } from '../../domain/com/random';
import type { DomainPlayer, GameState, Team } from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';
import { ComSearchService } from './com-search.service';

class TsWorkerComSearchService extends ComSearchService {
  /** A TypeScript worker takes seconds to load in tests. */
  protected readonly replyTimeoutMs = 20_000;

  protected createWorker(): Worker {
    return new Worker(join(__dirname, 'com-search.worker.ts'), {
      execArgv: [
        '-r',
        'ts-node/register/transpile-only',
        '-r',
        'tsconfig-paths/register',
      ],
    });
  }
}

class BrokenWorkerComSearchService extends ComSearchService {
  protected createWorker(): Worker {
    return new Worker('process.exit(3)', { eval: true });
  }
}

const seats = ['s0', 's1', 's2', 's3'].map(asSeatId);

function playStartState(): GameState {
  const deck = shuffled(FULL_DECK, seededRandom(4));
  const players: DomainPlayer[] = seats.map((seatId, i) => ({
    seatId,
    name: seatId,
    team: (i % 2) as Team,
    hand: deck.slice(i * 10, i * 10 + 10),
    isPasser: i !== 0,
    isCOM: true,
  }));
  const declaration = {
    seatId: seats[0],
    team: 0 as Team,
    trumpType: 'herz' as const,
    numberOfPairs: 6,
    timestamp: 0,
  };
  return {
    players,
    currentSeatId: seats[0],
    gamePhase: 'play',
    deck: [],
    teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
    teamScoreRecords: { 0: [], 1: [] },
    blowState: {
      currentTrump: 'herz',
      currentHighestDeclaration: declaration,
      declarations: [declaration],
      actionHistory: [],
      isRoundCancelled: false,
      currentBlowIndex: 0,
    },
    playState: {
      currentField: {
        cards: [],
        playedBySeatIds: [],
        baseCard: '',
        dealerSeatId: seats[0],
        isComplete: false,
      },
      negriCard: deck[40],
      negriSeatId: seats[0],
      neguri: {},
      fields: [],
      openDeclared: false,
      revealedHands: {},
    },
    roundNumber: 1,
    pointsToWin: 17,
  };
}

describe('ComSearchService', () => {
  jest.setTimeout(30_000);

  it('answers with a legal card from the worker thread', async () => {
    const service = new TsWorkerComSearchService();
    const state = playStartState();
    try {
      const { card } = await service.choosePlay(state, seats[0], 'normal');
      const { playService } = createSimulatorServices();
      expect(
        playService.getCardPlayError(
          state.players[0].hand,
          state.playState!.currentField!,
          'herz',
          card,
        ),
      ).toBeNull();
    } finally {
      await service.onModuleDestroy();
    }
  });

  it('answers with a blow action from the worker thread', async () => {
    const service = new TsWorkerComSearchService();
    const state = playStartState();
    state.gamePhase = 'blow';
    state.playState = undefined;
    state.blowState.currentTrump = null;
    state.blowState.currentHighestDeclaration = null;
    state.blowState.declarations = [];
    try {
      const { action, searched } = await service.chooseBlow(
        state,
        seats[0],
        'normal',
      );
      expect(['declare', 'pass']).toContain(action.type);
      expect(searched).toBe(true);
    } finally {
      await service.onModuleDestroy();
    }
  });

  it('rejects when the worker dies, so the caller can play the rule move', async () => {
    const service = new BrokenWorkerComSearchService();
    await expect(
      service.choosePlay(playStartState(), seats[0], 'normal'),
    ).rejects.toThrow();
    await service.onModuleDestroy();
  });

  it('skips a request whose caller stopped waiting while it queued', async () => {
    const replies: unknown[] = [];
    const worker = new Worker(join(__dirname, 'com-search.worker.ts'), {
      execArgv: [
        '-r',
        'ts-node/register/transpile-only',
        '-r',
        'tsconfig-paths/register',
      ],
    });
    try {
      const reply = new Promise((resolve) => worker.once('message', resolve));
      worker.postMessage({
        id: 1,
        kind: 'play',
        state: playStartState(),
        seatId: seats[0],
        mode: 'normal',
        timeMs: 250,
        deadline: Date.now() - 1,
        seed: 1,
      });
      replies.push(await reply);
    } finally {
      await worker.terminate();
    }
    expect(replies).toEqual([
      { id: 1, error: 'COM search request expired in the queue' },
    ]);
  });
});
