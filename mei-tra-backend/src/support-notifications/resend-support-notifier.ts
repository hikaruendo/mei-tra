import type { SupportNotification } from '../types/support.types';
import type { ResendOperatorEmail } from '../adapters/resend-operator-email';
import type { ISupportNotifier } from './interfaces/support-notifier.interface';

const ADMIN_URL = 'https://meitra.kando1.com/ja/support/admin';

/** Tells the operator that a conversation happened. The message text stays out of the email. */
export class ResendSupportNotifier implements ISupportNotifier {
  constructor(private readonly email: ResendOperatorEmail) {}

  notify(notification: SupportNotification): Promise<void> {
    return this.email.send(
      'Meitra AIチャット: 新しい会話がありました',
      [
        `AIチャットで会話がありました（新しいメッセージ ${notification.newMessages}件）。`,
        `内容は運営画面で確認してください: ${ADMIN_URL}`,
        `会話ID: ${notification.conversationId}`,
      ].join('\n'),
    );
  }
}
