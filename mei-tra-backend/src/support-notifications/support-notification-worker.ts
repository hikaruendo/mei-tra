import type { ISupportNotificationRepository } from './interfaces/support-notification.repository.interface';
import type { ISupportNotifier } from './interfaces/support-notifier.interface';

export const SUPPORT_IDLE_MINUTES = 30;
const BATCH = 20;

export class SupportNotificationWorker {
  constructor(
    private readonly repository: ISupportNotificationRepository,
    private readonly notifier: ISupportNotifier,
  ) {}

  /** Emails every conversation that has been quiet for 30 minutes, until none are left or the deadline passes. */
  async run(deadlineMs = 90_000): Promise<{ sent: number; failed: number }> {
    const until = Date.now() + deadlineMs;
    let sent = 0,
      failed = 0;
    while (Date.now() < until) {
      const notifications = await this.repository.claim(
        SUPPORT_IDLE_MINUTES,
        BATCH,
      );
      if (!notifications.length) break;
      for (const notification of notifications) {
        try {
          await this.notifier.notify(notification);
          sent++;
        } catch {
          failed++;
          // Released claims are sent again on the next run.
          await this.repository.release(notification).catch(() => undefined);
        }
      }
      if (failed) break;
    }
    return { sent, failed };
  }
}
