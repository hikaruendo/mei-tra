import type {
  ArchiveJob,
  ArchivePayload,
} from '../../types/game-archive.types';
export interface IGameArchiveRepository {
  claim(): Promise<ArchiveJob | null>;
  payload(job: ArchiveJob): Promise<ArchivePayload>;
  valid(job: ArchiveJob): Promise<boolean>;
  finish(job: ArchiveJob, validation: 'passed' | 'failed'): Promise<boolean>;
  fail(job: ArchiveJob): Promise<void>;
  prune(): Promise<number>;
}
