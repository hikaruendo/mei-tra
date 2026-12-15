import type { SupportNotification } from '../../types/support.types';

export interface ISupportNotificationRepository {
  /** Marks conversations idle for idleMinutes as notified and returns them. */
  claim(idleMinutes: number, limit: number): Promise<SupportNotification[]>;
  /** Undoes a claim whose email was not sent. */
  release(notification: SupportNotification): Promise<void>;
}
