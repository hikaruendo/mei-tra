import type { StoredArchiveObject } from '../../types/game-archive.types';
export interface IGameArchiveStorage {
  get(key: string): Promise<StoredArchiveObject | null>;
  put(
    key: string,
    body: Buffer,
    condition?: { etag?: string; absent?: boolean },
  ): Promise<void>;
  remove(key: string): Promise<void>;
  purge(prefix: string, keep?: string): Promise<void>;
}
