import type { IGameArchiveRepository } from './interfaces/game-archive.repository.interface';
import type { IGameArchiveStorage } from './interfaces/game-archive-storage.interface';
import type { IGameArchiveAlerts } from './interfaces/game-archive-alerts.interface';
import type { ArchiveManifest } from '../types/game-archive.types';
import {
  ARCHIVE_SCHEMA_VERSION,
  archiveHash,
  archivePrefix,
  buildArchiveChunk,
  learningEligible,
} from '../domain/game-archive';
import { archiveErrorCode } from './archive-error-code';

const MAX_CONSECUTIVE_FAILURES = 3;

export class GameArchiveWorker {
  constructor(
    private readonly repository: IGameArchiveRepository,
    private readonly storage: IGameArchiveStorage,
    private readonly alerts: IGameArchiveAlerts,
  ) {}
  // timeout-minutes in .github/workflows/game-log-archive.yml (3 minutes)
  // also covers checkout and npm ci, so the deadline stays well below it.
  async run(
    limit = Number.POSITIVE_INFINITY,
    deadlineMs = 90_000,
  ): Promise<{ processed: number; failed: number; pruned: number }> {
    const until = Date.now() + deadlineMs;
    let processed = 0,
      failed = 0,
      consecutiveFailures = 0;
    while (
      processed + failed < limit &&
      consecutiveFailures < MAX_CONSECUTIVE_FAILURES &&
      Date.now() < until
    ) {
      const job = await this.repository.claim();
      if (!job) break;
      const prefix = archivePrefix(job.id),
        manifestKey = prefix + 'manifest.json';
      let written: string | undefined;
      try {
        const old = await this.storage.get(manifestKey);
        const prior = old
          ? (JSON.parse(old.body.toString()) as ArchiveManifest)
          : null;
        if (
          prior &&
          (prior.match_id !== job.id ||
            (prior.schema_version !== 1 &&
              prior.schema_version !== ARCHIVE_SCHEMA_VERSION))
        )
          throw new Error('archive_manifest_identity_mismatch');
        if (prior && prior.archive_revision > job.archive_revision)
          throw new Error('archive_manifest_ahead_of_database');
        if (!(await this.repository.valid(job)))
          throw new Error('archive_lease_lost');
        let manifest: ArchiveManifest = {
          schema_version: ARCHIVE_SCHEMA_VERSION,
          match_id: job.id,
          archive_revision: job.archive_revision,
          through: job.archived_through_seq,
          deleted: false,
          learning_allowed: false,
          files: prior?.files ?? [],
        };
        let valid = true;
        if (job.archive_operation === 'upload') {
          if (prior?.deleted) throw new Error('archive_privacy_tombstone');
          if (
            job.archived_through_seq > 0 &&
            (!prior || prior.through < job.archived_through_seq)
          )
            throw new Error('archive_manifest_progress_missing');
          const from = job.archived_through_seq + 1;
          const to = job.pending_to_seq ?? 0;
          manifest.files = manifest.files.filter((file) => {
            if (file.to < from || file.from > to) return true;
            if (file.from === from && file.to === to) return false;
            throw new Error('archive_manifest_range_conflict');
          });
          const payload = await this.repository.payload(job);
          const chunk = buildArchiveChunk(payload);
          valid = chunk.valid;
          if (!(await this.repository.valid(job)))
            throw new Error('archive_lease_lost');
          written = `${prefix}chunks/${job.archived_through_seq + 1}-${job.pending_to_seq}-r${job.archive_revision}.json.gz`;
          await this.storage.put(written, chunk.body, { absent: true });
          const saved = await this.storage.get(written);
          if (!saved || archiveHash(saved.body) !== archiveHash(chunk.body))
            throw new Error('archive_readback_mismatch');
          manifest = {
            ...manifest,
            through: job.pending_to_seq ?? job.archived_through_seq,
            learning_allowed:
              learningEligible(job, payload.learningAllowed, valid) &&
              manifest.files.every((f) => !f.missing.length),
            files: [
              ...manifest.files,
              {
                key: written,
                sha256: archiveHash(chunk.body),
                from: job.archived_through_seq + 1,
                to: job.pending_to_seq ?? 0,
                missing: chunk.missing,
              },
            ],
          };
        } else if (job.archive_operation === 'purge_all') {
          manifest = {
            ...manifest,
            deleted: true,
            learning_allowed: false,
            files: [],
          };
        } else {
          manifest = { ...manifest, learning_allowed: false };
          await this.storage.purge(prefix + 'derived/');
        }
        if (!(await this.repository.valid(job)))
          throw new Error('archive_lease_lost');
        await this.storage.put(
          manifestKey,
          Buffer.from(JSON.stringify(manifest)),
          old ? { etag: old.etag } : { absent: true },
        );
        const verified = await this.storage.get(manifestKey);
        if (
          !verified ||
          archiveHash(verified.body) !== archiveHash(JSON.stringify(manifest))
        )
          throw new Error('archive_manifest_readback_mismatch');
        if (job.archive_operation === 'purge_all')
          await this.storage.purge(prefix, manifestKey);
        if (!(await this.repository.finish(job, valid ? 'passed' : 'failed')))
          throw new Error('archive_lease_lost');
        if (job.attempt_count > 0)
          await this.alerts
            .notify('recovered', job.id)
            .catch(() => console.error('archive_alert_failed'));
        processed++;
        consecutiveFailures = 0;
      } catch (error) {
        // Never log raw payloads, credentials or provider exceptions.
        console.error('archive_job_failed', archiveErrorCode(error));
        if (written && !(await this.repository.valid(job)))
          await this.storage.remove(written).catch(() => undefined);
        await this.repository.fail(job);
        if (job.attempt_count >= 6)
          await this.alerts
            .notify('delayed', job.id)
            .catch(() => console.error('archive_alert_failed'));
        failed++;
        consecutiveFailures++;
      }
    }
    // Each call deletes a few matches so it stays under the database's
    // statement timeout; repeat until nothing is left or time runs out.
    let pruned = 0;
    for (;;) {
      const removed = await this.repository.prune();
      pruned += removed;
      if (removed === 0 || Date.now() >= until) break;
    }
    return { processed, failed, pruned };
  }
}
