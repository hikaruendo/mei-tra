import type { ISupportNotificationRepository } from './interfaces/support-notification.repository.interface';
import type { ISupportNotifier } from './interfaces/support-notifier.interface';
import type { SupportNotification } from '../types/support.types';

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
    let sent = 0;
    let failed = 0;
    while (Date.now() < until) {
      const notifications = await this.repository.claim(
        SUPPORT_IDLE_MINUTES,
        BATCH,
      );
      if (!notifications.length) break;
      for (const [index, notification] of notifications.entries()) {
        if (Date.now() >= until) {
          // Out of time: hand the unsent claims back so the next run sends them.
          await this.releaseAll(notifications.slice(index));
          return { sent, failed };
        }
        try {
          await this.notifier.notify(notification);
          sent++;
        } catch {
          failed++;
          await this.releaseAll([notification]);
        }
      }
      if (failed) break;
    }
    return { sent, failed };
  }

  private async releaseAll(notifications: SupportNotification[]) {
    for (const notification of notifications)
      await this.repository.release(notification).catch(() => {
        // The claim stays, so this conversation is not emailed again.
        console.error('support_notification_release_failed');
      });
  }
}
