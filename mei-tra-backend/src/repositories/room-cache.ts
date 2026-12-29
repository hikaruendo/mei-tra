import { Injectable } from '@nestjs/common';
import type { Room } from '../types/room.types';

const DEFAULT_TTL_MS = 30_000;

export const ANY_ROOM = '*';

interface CachedRoom {
  room: Room;
  expiresAt: number;
}

/**
 * Rooms already read from the database, shared by the repositories.
 *
 * Every repository method that writes `rooms` or `room_players` must do it
 * through `write`. The time limit only covers changes made outside this
 * process, such as the daily SQL cleanup. ROOM_CACHE_TTL_MS=0 turns the cache
 * off.
 */
@Injectable()
export class RoomCache {
  private readonly rooms = new Map<string, CachedRoom>();
  private readonly writing = new Map<string, number>();
  private readonly uncertainUntil = new Map<string, number>();
  private readonly ttlMs = readTtlMs();
  private generation = 0;

  /** A copy, because callers edit the room they receive before saving it. */
  get(roomId: string): Room | null {
    const cached = this.rooms.get(roomId);
    if (!cached || cached.expiresAt <= Date.now()) return null;
    return structuredClone(cached.room);
  }

  async getOrLoad(
    roomId: string,
    load: () => Promise<Room | null>,
  ): Promise<Room | null> {
    const cached = this.get(roomId);
    if (cached) return cached;

    const generation = this.generation;
    const room = await load();
    // A write that ran during the read may be missing from its result.
    if (room && generation === this.generation && this.canStore(roomId)) {
      this.rooms.set(roomId, {
        room: structuredClone(room),
        expiresAt: Date.now() + this.ttlMs,
      });
    }
    return room;
  }

  /**
   * Runs a write that changes the room, or any room for ANY_ROOM. Until it
   * answers, reads go to the database, which may already have committed it.
   */
  async write<T extends { error: unknown }>(
    roomId: string,
    run: () => PromiseLike<T>,
  ): Promise<T> {
    this.writing.set(roomId, (this.writing.get(roomId) ?? 0) + 1);
    this.invalidate(roomId);
    let answered = false;
    try {
      const result = await run();
      answered = !result.error;
      return result;
    } finally {
      const remaining = (this.writing.get(roomId) ?? 1) - 1;
      if (remaining > 0) this.writing.set(roomId, remaining);
      else this.writing.delete(roomId);
      this.invalidate(roomId);
      // After a lost connection the database can still commit it later.
      if (!answered) this.uncertainUntil.set(roomId, Date.now() + this.ttlMs);
    }
  }

  invalidate(roomId: string): void {
    this.generation += 1;
    if (roomId === ANY_ROOM) this.rooms.clear();
    else this.rooms.delete(roomId);
  }

  private canStore(roomId: string): boolean {
    this.dropExpired();
    return (
      this.ttlMs > 0 &&
      [roomId, ANY_ROOM].every(
        (key) => !this.writing.has(key) && !this.uncertainUntil.has(key),
      )
    );
  }

  private dropExpired(): void {
    const now = Date.now();
    for (const [roomId, cached] of this.rooms) {
      if (cached.expiresAt <= now) this.rooms.delete(roomId);
    }
    for (const [roomId, until] of this.uncertainUntil) {
      if (until <= now) this.uncertainUntil.delete(roomId);
    }
  }
}

function readTtlMs(): number {
  const configured = process.env.ROOM_CACHE_TTL_MS?.trim();
  if (!configured) return DEFAULT_TTL_MS;
  const ttlMs = Number(configured);
  return Number.isFinite(ttlMs) && ttlMs >= 0 ? ttlMs : DEFAULT_TTL_MS;
}
