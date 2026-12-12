import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { GameMode } from '@contracts/room';
import { isComSearchEnabled } from '../../domain/com/com-strength';
import type {
  SearchedBlow,
  SearchedPlay,
} from '../../domain/com/search-strategy';
import type { GameState } from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';
import type {
  ComSearchChoice,
  ComSearchReply,
  ComSearchRequest,
} from './com-search.protocol';

const SEARCH_TIME_MS = 250;
/**
 * How long a caller waits, queueing behind other rooms' searches included.
 * A request that waits behind another search gets the time left, and past
 * this the COM plays the rule move, so a move takes about 400ms at most.
 */
const REPLY_TIMEOUT_MS = 400;
/** The server has 512MB. A search past this heap size ends the worker, and the next request starts a new one. */
const WORKER_HEAP_MB = 96;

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
  private nextId = 1;

  /** The blow action, and whether the search chose it. */
  async chooseBlow(
    state: GameState,
    seatId: SeatId,
    mode: GameMode,
  ): Promise<SearchedBlow> {
    const { action, searched } = await this.request(
      'blow',
      state,
      seatId,
      mode,
    );
    if (!action) throw new Error('COM search returned no blow action');
    return { action, searched };
  }

  /** The card, for a Joker lead the base suit the search scored it with, and whether the search chose it. */
  async choosePlay(
    state: GameState,
    seatId: SeatId,
    mode: GameMode,
  ): Promise<SearchedPlay> {
    const { card, baseSuit, searched } = await this.request(
      'play',
      state,
      seatId,
      mode,
    );
    if (!card) throw new Error('COM search returned no card');
    return { card, baseSuit, searched };
  }

  async chooseBaseSuit(
    state: GameState,
    seatId: SeatId,
    mode: GameMode,
  ): Promise<{ baseSuit: string; searched: boolean }> {
    const { baseSuit, searched } = await this.request(
      'base-suit',
      state,
      seatId,
      mode,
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
    await worker?.terminate();
  }

  protected createWorker(): Worker {
    return new Worker(join(__dirname, 'com-search.worker.js'), {
      resourceLimits: { maxOldGenerationSizeMb: WORKER_HEAP_MB },
    });
  }

  private request(
    kind: ComSearchRequest['kind'],
    state: GameState,
    seatId: SeatId,
    mode: GameMode,
  ): Promise<ComSearchChoice> {
    const id = this.nextId++;
    const message: ComSearchRequest = {
      id,
      kind,
      state,
      seatId,
      mode,
      timeMs: SEARCH_TIME_MS,
      deadline: Date.now() + this.replyTimeoutMs,
      seed: Math.floor(Math.random() * 2 ** 31),
    };
    return new Promise<ComSearchChoice>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('COM search timed out'));
      }, this.replyTimeoutMs);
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
