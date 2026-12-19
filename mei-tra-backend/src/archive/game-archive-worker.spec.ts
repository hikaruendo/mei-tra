import { GameArchiveWorker } from './game-archive-worker';
import { archiveFixture } from '../domain/__fixtures__/game-archive.fixture';
import type { IGameArchiveStorage } from './interfaces/game-archive-storage.interface';
import type {
  ArchiveManifest,
  StoredArchiveObject,
} from '../types/game-archive.types';

class MemoryStorage implements IGameArchiveStorage {
  objects = new Map<string, StoredArchiveObject>();
  revision = 0;
  async get(key: string): Promise<StoredArchiveObject | null> {
    return this.getOriginal(key);
  }
  getOriginal(key: string): Promise<StoredArchiveObject | null> {
    return Promise.resolve(this.objects.get(key) ?? null);
  }
  async put(
    key: string,
    body: Buffer,
    condition?: { etag?: string; absent?: boolean },
  ) {
    const existing = this.objects.get(key);
    if (
      (condition?.absent && existing) ||
      (condition?.etag && condition.etag !== existing?.etag)
    )
      throw new Error('precondition');
    this.objects.set(key, { body, etag: String(++this.revision) });
  }
  async remove(key: string) {
    this.objects.delete(key);
  }
  async purge(prefix: string, keep?: string) {
    for (const key of this.objects.keys())
      if (key.startsWith(prefix) && key !== keep) this.objects.delete(key);
  }
}
const setup = () => {
  const payload = archiveFixture();
  const repository = {
    claim: jest
      .fn()
      .mockResolvedValueOnce(payload.match)
      .mockResolvedValue(null),
    payload: jest.fn().mockResolvedValue(payload),
    valid: jest.fn().mockResolvedValue(true),
    finish: jest.fn().mockResolvedValue(true),
    fail: jest.fn().mockResolvedValue(undefined),
    prune: jest.fn().mockResolvedValue(0),
  };
  const storage = new MemoryStorage();
  const alerts = { notify: jest.fn().mockResolvedValue(undefined) };
  return {
    payload,
    repository,
    storage,
    alerts,
    worker: new GameArchiveWorker(repository, storage, alerts),
  };
};
const purgeJobs = (payload: ReturnType<typeof archiveFixture>, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    ...payload.match,
    id: `60000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    archive_operation: 'purge_derived' as const,
  }));
const queueJobs = (
  repository: ReturnType<typeof setup>['repository'],
  jobs: ReturnType<typeof purgeJobs>,
) => {
  repository.claim.mockReset();
  for (const job of jobs) repository.claim.mockResolvedValueOnce(job);
  repository.claim.mockResolvedValue(null);
};
describe('archive worker', () => {
  it('prunes in batches until nothing is left', async () => {
    const { repository, worker } = setup();
    repository.prune
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(1)
      .mockResolvedValue(0);
    await expect(worker.run()).resolves.toMatchObject({ pruned: 7 });
    expect(repository.prune).toHaveBeenCalledTimes(4);
  });
  it('prunes once and stops when the deadline has passed', async () => {
    const { repository, worker } = setup();
    repository.prune.mockResolvedValue(3);
    await expect(worker.run(0, 0)).resolves.toMatchObject({ pruned: 3 });
    expect(repository.prune).toHaveBeenCalledTimes(1);
  });
  it('keeps claiming past ten jobs while time remains', async () => {
    const { worker, repository, payload } = setup();
    queueJobs(repository, purgeJobs(payload, 12));
    expect(await worker.run()).toEqual({ processed: 12, failed: 0, pruned: 0 });
  });
  it('keeps going when failures are separated by a successful job', async () => {
    const { worker, repository, payload } = setup();
    const jobs = purgeJobs(payload, 6);
    const failingIds = new Set([0, 1, 3, 4].map((i) => jobs[i].id));
    queueJobs(repository, jobs);
    repository.valid.mockImplementation((job: { id: string }) =>
      Promise.resolve(!failingIds.has(job.id)),
    );
    expect(await worker.run()).toEqual({ processed: 2, failed: 4, pruned: 0 });
  });
  it('stops a run after three failed jobs in a row', async () => {
    const { worker, repository, payload } = setup();
    repository.claim.mockReset();
    repository.claim.mockResolvedValue(payload.match);
    repository.valid.mockResolvedValue(false);
    expect((await worker.run()).failed).toBe(3);
    expect(repository.claim).toHaveBeenCalledTimes(3);
  });
  it('verifies objects and manifest before advancing the database watermark', async () => {
    const { worker, repository, storage } = setup();
    expect(await worker.run(1)).toEqual({ processed: 1, failed: 0, pruned: 0 });
    expect(repository.finish).toHaveBeenCalledWith(expect.anything(), 'passed');
    const manifest = [...storage.objects.entries()].find(([k]) =>
      k.endsWith('manifest.json'),
    )!;
    expect(JSON.parse(manifest[1].body.toString()).learning_allowed).toBe(true);
  });
  it('continues a schema 1 manifest and rewrites it as schema 2', async () => {
    const { worker, repository, storage, payload } = setup();
    const key = `matches/${payload.match.id}/manifest.json`;
    const oldFile = {
      key: `matches/${payload.match.id}/chunks/1-1-r1.json.gz`,
      sha256: 'a'.repeat(64),
      from: 1,
      to: 1,
      missing: [],
    };
    const legacy: ArchiveManifest = {
      schema_version: 1,
      match_id: payload.match.id,
      archive_revision: 1,
      through: 1,
      deleted: false,
      learning_allowed: false,
      files: [oldFile],
    };
    await storage.put(key, Buffer.from(JSON.stringify(legacy)));
    payload.match.archive_revision = 2;
    payload.match.archived_through_seq = 1;
    payload.match.pending_to_seq = 2;
    payload.frames[0].sequence_no = 2;
    payload.frames[0].action_data.state!.version = 1;
    expect(await worker.run(1)).toEqual({ processed: 1, failed: 0, pruned: 0 });
    expect(repository.finish).toHaveBeenCalledWith(expect.anything(), 'passed');
    const manifest = JSON.parse(
      storage.objects.get(key)!.body.toString(),
    ) as ArchiveManifest;
    expect(manifest.schema_version).toBe(2);
    expect(manifest.files[0]).toEqual(oldFile);
    expect(manifest.files).toHaveLength(2);
  });
  it('rejects a manifest from an unknown schema', async () => {
    const { worker, repository, storage, payload } = setup();
    await storage.put(
      `matches/${payload.match.id}/manifest.json`,
      Buffer.from(
        JSON.stringify({ schema_version: 3, match_id: payload.match.id }),
      ),
    );
    expect((await worker.run(1)).failed).toBe(1);
    expect(repository.finish).not.toHaveBeenCalled();
  });
  it('replaces a published range after failure to commit its DB watermark', async () => {
    const { worker, repository, storage, payload } = setup();
    repository.finish.mockResolvedValueOnce(false).mockResolvedValue(true);
    expect((await worker.run(1)).failed).toBe(1);
    repository.claim.mockResolvedValueOnce({
      ...payload.match,
      archive_revision: 2,
    });
    expect((await worker.run(1)).processed).toBe(1);
    const manifest = JSON.parse(
      storage.objects
        .get(`matches/${payload.match.id}/manifest.json`)!
        .body.toString(),
    ) as ArchiveManifest;
    expect(manifest.files).toHaveLength(1);
    expect(manifest.files[0].key).toContain('-r2.json.gz');
  });
  it('does not silently drop previously archived manifest ranges', async () => {
    const { worker, payload, repository } = setup();
    payload.match.archived_through_seq = 1;
    expect((await worker.run(1)).failed).toBe(1);
    expect(repository.finish).not.toHaveBeenCalled();
  });
  it('fails closed if S3 is ahead of a restored database revision', async () => {
    const { worker, repository, storage, payload } = setup();
    await storage.put(
      `matches/${payload.match.id}/manifest.json`,
      Buffer.from(
        JSON.stringify({
          schema_version: 1,
          match_id: payload.match.id,
          archive_revision: 999,
          through: 1,
          deleted: false,
          learning_allowed: false,
          files: [],
        }),
      ),
    );
    expect((await worker.run(1)).failed).toBe(1);
    expect(repository.payload).not.toHaveBeenCalled();
    expect(repository.finish).not.toHaveBeenCalled();
  });
  it('does not advance the watermark if readback is corrupted', async () => {
    const { worker, repository, storage } = setup();
    const get = (key: string): Promise<StoredArchiveObject | null> =>
      storage.getOriginal(key);
    storage.get = async (key) =>
      key.includes('/chunks/')
        ? { body: Buffer.from('corrupt'), etag: 'bad' }
        : get(key);
    expect((await worker.run(1)).failed).toBe(1);
    expect(repository.finish).not.toHaveBeenCalled();
    expect(repository.fail).toHaveBeenCalled();
  });
  it('keeps a privacy tombstone and repeats deletion if a stale upload appears later', async () => {
    const { worker, payload, repository, storage } = setup();
    payload.match.archive_operation = 'purge_all';
    const prefix = `matches/${payload.match.id}/`;
    await storage.put(prefix + 'chunks/old', Buffer.from('old'));
    expect((await worker.run(1)).processed).toBe(1);
    expect(storage.objects.has(prefix + 'chunks/old')).toBe(false);
    expect(
      JSON.parse(storage.objects.get(prefix + 'manifest.json')!.body.toString())
        .deleted,
    ).toBe(true);
    await storage.put(prefix + 'chunks/late', Buffer.from('late'));
    repository.claim.mockResolvedValueOnce({
      ...payload.match,
      archive_revision: 2,
    });
    await worker.run(1);
    expect(storage.objects.has(prefix + 'chunks/late')).toBe(false);
  });
  it('does not publish after its lease is revoked by opt-out or deletion', async () => {
    const { worker, repository, storage } = setup();
    repository.valid
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValue(false);
    expect((await worker.run(1)).failed).toBe(1);
    expect(repository.finish).not.toHaveBeenCalled();
    expect([...storage.objects.keys()]).toEqual([]);
  });
});
