import { Injectable } from '@nestjs/common';
import type { Room } from '../types/room.types';

const DEFAULT_TTL_MS = 30_000;

interface CachedRoom {
  room: Room;
  expiresAt: number;
}

/**
 * Rooms already read from the database, shared by the repositories.
 *
 * Every repository method that writes `rooms` or `room_players` must call
 * `invalidate`, also when the write fails, because it may still have been
 * committed. The time limit only covers changes made outside this process,
 * such as the daily SQL cleanup. ROOM_CACHE_TTL_MS=0 turns the cache off.
 */
@Injectable()
export class RoomCache {
  private readonly rooms = new Map<string, CachedRoom>();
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
    // A write that finished during the read may be missing from its result.
    if (room && this.ttlMs > 0 && generation === this.generation) {
      this.dropExpired();
      this.rooms.set(roomId, {
        room: structuredClone(room),
        expiresAt: Date.now() + this.ttlMs,
      });
    }
    return room;
  }

  invalidate(roomId: string): void {
    this.generation += 1;
    this.rooms.delete(roomId);
  }

  invalidateAll(): void {
    this.generation += 1;
    this.rooms.clear();
  }

  private dropExpired(): void {
    const now = Date.now();
    for (const [roomId, cached] of this.rooms) {
      if (cached.expiresAt <= now) this.rooms.delete(roomId);
    }
  }
}

function readTtlMs(): number {
  const configured = process.env.ROOM_CACHE_TTL_MS?.trim();
  if (!configured) return DEFAULT_TTL_MS;
  const ttlMs = Number(configured);
  return Number.isFinite(ttlMs) && ttlMs >= 0 ? ttlMs : DEFAULT_TTL_MS;
}
