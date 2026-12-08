import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database.generated.types';
import type { ArchiveJob, ArchivePayload } from '../types/game-archive.types';
import type { IGameArchiveRepository } from './interfaces/game-archive.repository.interface';
export class SupabaseGameArchiveRepository implements IGameArchiveRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}
  async claim(): Promise<ArchiveJob | null> {
    const { data, error } = await this.client.rpc('claim_game_archive');
    if (error) throw new Error('archive_claim_failed');
    return data as unknown as ArchiveJob | null;
  }
  async payload(job: ArchiveJob): Promise<ArchivePayload> {
    const { data, error } = await this.client.rpc('read_game_archive_payload', {
      p_match_id: job.id,
      p_revision: job.archive_revision,
    });
    if (error) throw new Error('archive_payload_failed');
    return data as unknown as ArchivePayload;
  }
  async valid(job: ArchiveJob): Promise<boolean> {
    const { data, error } = await this.client.rpc('game_archive_lease_valid', {
      p_match_id: job.id,
      p_revision: job.archive_revision,
    });
    if (error) throw new Error('archive_lease_check_failed');
    return data === true;
  }
  async finish(
    job: ArchiveJob,
    validation: 'passed' | 'failed',
  ): Promise<boolean> {
    const { data, error } = await this.client.rpc('finish_game_archive', {
      p_match_id: job.id,
      p_revision: job.archive_revision,
      p_validation: validation,
    });
    if (error) throw new Error('archive_finish_failed');
    return data === true;
  }
  async fail(job: ArchiveJob): Promise<void> {
    const { error } = await this.client.rpc('fail_game_archive', {
      p_match_id: job.id,
      p_revision: job.archive_revision,
    });
    if (error) throw new Error('archive_fail_failed');
  }
  async prune(): Promise<number> {
    const { data, error } = await this.client.rpc(
      'prune_archived_game_details',
    );
    if (error) throw new Error('archive_prune_failed');
    return data ?? 0;
  }
}
