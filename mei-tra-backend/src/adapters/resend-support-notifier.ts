import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ISupportNotifier } from '../services/interfaces/support-notifier.interface';
import type { SupportNotification } from '../types/support.types';

const OPERATOR_ADDRESS = 'contact@kando1.com';

/** Emails the operator that a conversation happened. The message text stays out of the email. */
@Injectable()
export class ResendSupportNotifier implements ISupportNotifier {
  /** Replaced in tests. */
  request: typeof fetch = (...args: Parameters<typeof fetch>) => fetch(...args);

  constructor(private readonly config: ConfigService) {}

  private get key() {
    return this.config.get<string>('RESEND_API_KEY') || '';
  }

  private get from() {
    return this.config.get<string>('SUPPORT_NOTIFY_FROM') || '';
  }

  get configured() {
    return Boolean(this.key && this.from);
  }

  private get adminUrl() {
    const origin = (
      this.config.get<string>('FRONTEND_URL_PROD') ||
      'https://meitra.kando1.com'
    ).replace(/\/+$/, '');
    return `${origin}/ja/support/admin`;
  }

  async notify(notification: SupportNotification): Promise<void> {
    const result = await this.request('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.from,
        to: [OPERATOR_ADDRESS],
        subject: 'Meitra AIチャット: 新しい会話がありました',
        text: [
          `AIチャットで会話がありました（新しいメッセージ ${notification.newMessages}件）。`,
          `内容は運営画面で確認してください: ${this.adminUrl}`,
          `会話ID: ${notification.conversationId}`,
        ].join('\n'),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!result.ok) throw new Error('support_notification_failed');
  }
}
