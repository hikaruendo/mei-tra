import type { Json } from './database.generated.types';

export interface ArchiveJob {
  id: string;
  mode: 'normal' | 'pro';
  status: 'in_progress' | 'completed' | 'abandoned';
  validation_status: 'legacy' | 'pending' | 'passed' | 'failed';
  archive_operation: 'upload' | 'purge_derived' | 'purge_all';
  archive_revision: number;
  archived_through_seq: number;
  pending_to_seq: number | null;
  attempt_count: number;
  started_at: string;
  completed_at: string | null;
}
export interface ArchiveFrame {
  sequence_no: number;
  timestamp: string;
  action_type: string;
  actor_participant_id: string | null;
  action_data: {
    state?: Record<string, Json | undefined>;
    roster?: { seatId: string; seatIndex: number; participantId: string }[];
  };
}
export interface ArchivePayload {
  /** points_to_win is absent when the DB predates the learning-log migration. */
  match: ArchiveJob & { points_to_win?: number | null };
  learningAllowed: boolean;
  participants: {
    id: string;
    /** Absent when the DB predates the learning-log migration. */
    user_id?: string | null;
    learning_consent?: boolean | null;
    seat_index: number | null;
    team: number;
    controller_type: string;
    joined_at: string;
    left_at: string | null;
    started_match: boolean;
  }[];
  frames: ArchiveFrame[];
}
export interface ArchiveFile {
  key: string;
  sha256: string;
  from: number;
  to: number;
  missing: number[];
}
/** Schema 1 manifests from before the learning-log format stay readable. */
export interface ArchiveManifest {
  schema_version: 1 | 2;
  match_id: string;
  archive_revision: number;
  through: number;
  deleted: boolean;
  learning_allowed: boolean;
  files: ArchiveFile[];
}
export interface StoredArchiveObject {
  body: Buffer;
  etag: string;
}
