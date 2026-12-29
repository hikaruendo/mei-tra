import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { ComPersonalityChoices, GameMode } from '@contracts/room';
import { comPersonalityFor } from '../../domain/com/com-personality';
import { isComSearchEnabled } from '../../domain/com/com-strength';
import type {
  SearchedBlow,
  SearchedPlay,
} from '../../domain/com/search-strategy';
import { buildComObservation } from '../../domain/com/observation';
import type { GameState } from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';
import { ComSearchStats } from './com-search-stats';
import { DEFAULT_SEARCH_TIME_MS, searchTimeMsFor } from './com-search-time';
import type {
  ComSearchChoice,
  ComSearchReply,
  ComSearchRequest,
} from './com-search.protocol';

/**
 * How long a COM whose turn has come waits for an answer, queueing behind
 * other rooms' searches included. Past this it plays the rule move.
 */
const REPLY_TIMEOUT_MS = 400;
/** How long an answer prepared ahead is kept after the turn it was meant for. */
const PREPARED_KEEP_MS = 5_000;
/** The server has 512MB. A search past this heap size ends the worker, and the next request starts a new one. */
const WORKER_HEAP_MB = 96;

type SearchKind = ComSearchRequest['kind'];

interface Pending {
  resolve: (value: ComSearchChoice) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

/**
 * Runs the つよい COM's search on one worker thread, so a search never blocks
 * the event loop that serves every room. The worker takes one request at a
 * time. A request that fails or waits too long rejects, and the caller plays
 * the rule-based move instead.
 */
@Injectable()
export class ComSearchService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ComSearchService.name);
  protected readonly replyTimeoutMs: number = REPLY_TIMEOUT_MS;
  private worker: Worker | null = null;
  private readonly pending = new Map<number, Pending>();
  /** Searches started before their turn, by the position they were asked about. */
  private readonly prepared = new Map<string, Promise<ComSearchChoice>>();
  private readonly stats = new ComSearchStats((summary) =>
    this.logger.log(summary),
  );
  private nextId = 1;

  /**
   * Starts the search for a turn that will be played after `waitMs`. When the
   * seat still sees the same position then, `chooseBlow` and `choosePlay`
   * answer from it.
   */
  prepare(
    kind: 'blow' | 'play',
    state: GameState,
    seatId: SeatId,
    mode: GameMode,
    waitMs: number,
    personalities?: ComPersonalityChoices,
  ): void {
    const position = positionKey(kind, state, seatId, mode);
    if (this.prepared.has(position)) return;
    const choice = this.search(kind, state, seatId, mode, {
      timeMs: searchTimeMsFor(handCount(state, seatId)),
      waitMs,
      personalities,
    });
    this.prepared.set(position, choice);
    const forget = () => {
      if (this.prepared.get(position) === choice) {
        this.prepared.delete(position);
      }
    };
    // A search that fails before its turn is forgotten, so the turn searches on
    // the spot. One that fails after the turn began plays the rule move.
    choice.catch(forget);
    setTimeout(forget, waitMs + PREPARED_KEEP_MS).unref();
  }

  /** The blow action, and whether the search chose it. */
  async chooseBlow(
    state: GameState,
    seatId: SeatId,
    mode: GameMode,
    personalities?: ComPersonalityChoices,
  ): Promise<SearchedBlow> {
    const { action, searched } = await this.request(
      'blow',
      state,
      seatId,
      mode,
      personalities,
    );
    if (!action) throw new Error('COM search returned no blow action');
    return { action, searched };
  }

  /** The card, for a Joker lead the base suit the search scored it with, and whether the search chose it. */
  async choosePlay(
    state: GameState,
    seatId: SeatId,
    mode: GameMode,
    personalities?: ComPersonalityChoices,
  ): Promise<SearchedPlay> {
    const { card, baseSuit, searched } = await this.request(
      'play',
      state,
      seatId,
      mode,
      personalities,
    );
    if (!card) throw new Error('COM search returned no card');
    return { card, baseSuit, searched };
  }

  async chooseBaseSuit(
    state: GameState,
    seatId: SeatId,
    mode: GameMode,
    personalities?: ComPersonalityChoices,
  ): Promise<{ baseSuit: string; searched: boolean }> {
    const { baseSuit, searched } = await this.request(
      'base-suit',
      state,
      seatId,
      mode,
      personalities,
    );
    if (!baseSuit) throw new Error('COM search returned no base suit');
    return { baseSuit, searched };
  }

  /** Start the worker with the server, so the first つよい move does not wait for it to load. */
  onModuleInit(): void {
    if (isComSearchEnabled()) this.ensureWorker();
  }

  async onModuleDestroy(): Promise<void> {
    const worker = this.worker;
    this.worker = null;
    this.rejectAll(new Error('COM search service stopped'));
    this.stats.flush();
    await worker?.terminate();
  }

  protected createWorker(): Worker {
    return new Worker(join(__dirname, 'com-search.worker.js'), {
      resourceLimits: { maxOldGenerationSizeMb: WORKER_HEAP_MB },
    });
  }

  /** The prepared answer for this position, or a search on the spot. */
  private request(
    kind: SearchKind,
    state: GameState,
    seatId: SeatId,
    mode: GameMode,
    personalities?: ComPersonalityChoices,
  ): Promise<ComSearchChoice> {
    const position = positionKey(kind, state, seatId, mode);
    const prepared = this.prepared.get(position);
    if (prepared) {
      this.prepared.delete(position);
      return prepared;
    }
    // The room's action queue waits for this one, so it never takes longer
    // than the default time.
    return this.search(kind, state, seatId, mode, {
      timeMs: Math.min(
        DEFAULT_SEARCH_TIME_MS,
        searchTimeMsFor(handCount(state, seatId)),
      ),
      waitMs: 0,
      personalities,
    });
  }

  private search(
    kind: SearchKind,
    state: GameState,
    seatId: SeatId,
    mode: GameMode,
    {
      timeMs,
      waitMs,
      personalities,
    }: {
      timeMs: number;
      waitMs: number;
      personalities?: ComPersonalityChoices;
    },
  ): Promise<ComSearchChoice> {
    const id = this.nextId++;
    const now = Date.now();
    const timeoutMs = waitMs + this.replyTimeoutMs;
    const message: ComSearchRequest = {
      id,
      kind,
      state,
      seatId,
      mode,
      timeMs,
      wantedBy: now + waitMs,
      deadline: now + timeoutMs,
      seed: Math.floor(Math.random() * 2 ** 31),
      personality: comPersonalityFor(state, seatId, personalities),
    };
    const reply = new Promise<ComSearchChoice>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('COM search timed out'));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ensureWorker().postMessage(message);
      } catch (error) {
        this.settle(
          id,
          error instanceof Error ? error : new Error(String(error)),
        );
      }
    });
    const group =
      kind === 'blow' ? 'blow' : `${handCount(state, seatId)} cards`;
    reply.then(
      ({ samples }) => {
        if (samples !== null) this.stats.recordSearch(group, samples);
      },
      () => this.stats.recordFailure(),
    );
    return reply;
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = this.createWorker();
    worker.unref();
    worker.on('message', (reply: ComSearchReply) => {
      this.settle(
        reply.id,
        'error' in reply ? new Error(reply.error) : reply.value,
      );
    });
    const restart = (error: Error) => {
      if (this.worker !== worker) return;
      this.worker = null;
      this.logger.error(`COM search worker stopped: ${error.message}`);
      this.rejectAll(error);
    };
    worker.on('error', restart);
    worker.on('exit', (code) =>
      restart(new Error(`COM search worker exited with code ${code}`)),
    );
    this.worker = worker;
    return worker;
  }

  private settle(id: number, result: ComSearchChoice | Error): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    clearTimeout(pending.timer);
    if (result instanceof Error) pending.reject(result);
    else pending.resolve(result);
  }

  private rejectAll(error: Error): void {
    for (const id of [...this.pending.keys()]) this.settle(id, error);
  }
}

function handCount(state: GameState, seatId: SeatId): number {
  return (
    state.players.find((player) => player.seatId === seatId)?.hand.length ?? 0
  );
}

/**
 * Everything the search reads: what the seat can see, and whether its hand is
 * broken. The same key means the same question.
 */
function positionKey(
  kind: SearchKind,
  state: GameState,
  seatId: SeatId,
  mode: GameMode,
): string {
  const player = state.players.find((candidate) => candidate.seatId === seatId);
  return stableStringify([
    kind,
    buildComObservation(state, seatId, mode),
    player?.hasBroken ?? false,
    player?.hasRequiredBroken ?? false,
  ]);
}

/** JSON text with sorted keys: saving the state to the database reorders them. */
function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : item,
  );
}
