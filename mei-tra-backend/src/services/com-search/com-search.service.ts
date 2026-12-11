import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { GameMode } from '@contracts/room';
import type { GameState } from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';
import type {
  ComSearchChoice,
  ComSearchReply,
  ComSearchRequest,
} from './com-search.protocol';

const SEARCH_TIME_MS = 250;
/** How long a caller waits, queueing behind other rooms' searches included. */
const REPLY_TIMEOUT_MS = 2_000;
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
export class ComSearchService implements OnModuleDestroy {
  private readonly logger = new Logger(ComSearchService.name);
  private worker: Worker | null = null;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;

  /** The card, and for a Joker lead the base suit the search scored it with. */
  async choosePlay(
    state: GameState,
    seatId: SeatId,
    mode: GameMode,
  ): Promise<{ card: string; baseSuit?: string }> {
    const { card, baseSuit } = await this.request('play', state, seatId, mode);
    if (!card) throw new Error('COM search returned no card');
    return { card, baseSuit };
  }

  async chooseBaseSuit(
    state: GameState,
    seatId: SeatId,
    mode: GameMode,
  ): Promise<string> {
    const { baseSuit } = await this.request('base-suit', state, seatId, mode);
    if (!baseSuit) throw new Error('COM search returned no base suit');
    return baseSuit;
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
      deadline: Date.now() + REPLY_TIMEOUT_MS,
      seed: Math.floor(Math.random() * 2 ** 31),
    };
    return new Promise<ComSearchChoice>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('COM search timed out'));
      }, REPLY_TIMEOUT_MS);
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
