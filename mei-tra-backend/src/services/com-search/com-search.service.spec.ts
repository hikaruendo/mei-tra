import { EventEmitter } from 'node:events';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { createSimulatorServices } from '../../domain/com/arena';
import {
  comPersonalityFor,
  NO_PERSONALITY,
} from '../../domain/com/com-personality';
import { FULL_DECK } from '../../domain/com/deck';
import { seededRandom, shuffled } from '../../domain/com/random';
import type {
  DomainPlayer,
  Field,
  GameState,
  Team,
} from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';
import type { ComSearchRequest } from './com-search.protocol';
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

/** Records the requests and answers them only when the test says so. */
class ManualWorkerComSearchService extends ComSearchService {
  readonly requests: ComSearchRequest[] = [];
  private readonly fakeWorker = Object.assign(new EventEmitter(), {
    unref: () => undefined,
    terminate: () => Promise.resolve(0),
    postMessage: (request: ComSearchRequest) => this.requests.push(request),
  });

  protected createWorker(): Worker {
    return this.fakeWorker as unknown as Worker;
  }

  answer(index: number, card: string): void {
    const { id } = this.requests[index];
    const value = { card, searched: true, samples: 20 };
    this.fakeWorker.emit('message', { id, value });
  }

  fail(index: number): void {
    const { id } = this.requests[index];
    this.fakeWorker.emit('message', { id, error: 'no time' });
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
        wantedBy: Date.now() - 1,
        deadline: Date.now() - 1,
        seed: 1,
        personality: NO_PERSONALITY,
      });
      replies.push(await reply);
    } finally {
      await worker.terminate();
    }
    expect(replies).toEqual([
      { id: 1, error: 'COM search request expired in the queue' },
    ]);
  });

  describe('prepare', () => {
    const original = process.env.COM_SEARCH_TIME_MS;
    let service: ManualWorkerComSearchService;

    beforeEach(() => {
      process.env.COM_SEARCH_TIME_MS = '1000';
      service = new ManualWorkerComSearchService();
    });

    afterEach(async () => {
      if (original === undefined) delete process.env.COM_SEARCH_TIME_MS;
      else process.env.COM_SEARCH_TIME_MS = original;
      await service.onModuleDestroy();
    });

    it('answers the turn from the search started during the wait', async () => {
      const state = playStartState();
      service.prepare('play', state, seats[0], 'normal', 1_500);
      service.prepare('play', state, seats[0], 'normal', 1_500);
      const card = state.players[0].hand[3];
      // Saving the state to the database and back reorders its keys.
      const reloaded = structuredClone(state);
      const field = Object.entries(state.playState!.currentField!).reverse();
      reloaded.playState!.currentField = Object.fromEntries(
        field,
      ) as unknown as Field;
      const choice = service.choosePlay(reloaded, seats[0], 'normal');
      service.answer(0, card);

      expect((await choice).card).toBe(card);
      expect(service.requests).toHaveLength(1);
      expect(service.requests[0].timeMs).toBe(1_000);
    });

    it('searches again for the default time when the position changed', async () => {
      const changes: ((state: GameState) => void)[] = [
        (state) => state.players[0].hand.pop(),
        (state) => {
          const field = state.playState!.currentField!;
          field.cards.push('5♠');
          field.playedBySeatIds.push(seats[3]);
        },
        (state) =>
          state.playState!.fields.push({
            cards: ['5♠', '6♠', '7♠', '8♠'],
            winnerSeatId: seats[3],
            winnerTeam: 1,
            dealerSeatId: seats[0],
          }),
      ];
      for (const [i, change] of changes.entries()) {
        const state = playStartState();
        state.roundNumber = i;
        service.prepare('play', state, seats[0], 'normal', 1_500);
        change(state);
        const choice = service.choosePlay(state, seats[0], 'normal');
        const onTheSpot = service.requests[2 * i + 1];
        expect(onTheSpot.timeMs).toBe(250);
        service.answer(2 * i + 1, state.players[0].hand[0]);
        expect((await choice).card).toBe(state.players[0].hand[0]);
      }
    });

    it("asks with the seat's personality", () => {
      const state = playStartState();
      for (const seatId of seats) {
        service.prepare('play', state, seatId, 'normal', 1_500);
      }
      expect(service.requests.map(({ personality }) => personality)).toEqual(
        seats.map((seatId) => comPersonalityFor(state, seatId)),
      );
      expect(
        new Set(service.requests.map(({ personality }) => personality.name))
          .size,
      ).toBe(4);
    });

    it('asks with the personality the host chose', () => {
      const state = playStartState();
      state.players[0].name = 'COM 1';
      const choices = ['steady' as const, null, null];
      service.prepare('play', state, seats[0], 'normal', 1_500, choices);
      service.prepare('blow', state, seats[0], 'normal', 1_500, choices);
      expect(
        service.requests.map(({ personality }) => personality.name),
      ).toEqual(['steady', 'steady']);
    });

    it('searches again on the turn when the search ahead failed', async () => {
      const state = playStartState();
      service.prepare('play', state, seats[0], 'normal', 1_500);
      service.fail(0);
      await new Promise((resolve) => setImmediate(resolve));

      const choice = service.choosePlay(state, seats[0], 'normal');
      service.answer(1, state.players[0].hand[0]);
      expect((await choice).card).toBe(state.players[0].hand[0]);
    });
  });
});
