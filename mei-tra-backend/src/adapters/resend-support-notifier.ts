import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ResendOperatorEmail } from './resend-operator-email';
import type { ISupportNotifier } from '../services/interfaces/support-notifier.interface';

const ADMIN_URL = 'https://meitra.kando1.com/ja/support/admin';

/** Tells the operator that a user started an AI chat. The message text stays out of the email. */
@Injectable()
export class ResendSupportNotifier implements ISupportNotifier {
  constructor(private readonly config: ConfigService) {}

  get configured(): boolean {
    return (
      this.config.get<string>('SUPPORT_NOTIFY_ENABLED') === 'true' &&
      Boolean(this.config.get<string>('SUPPORT_NOTIFY_FROM')) &&
      Boolean(this.config.get<string>('RESEND_API_KEY'))
    );
  }

  conversationStarted(conversationId: string): Promise<void> {
    const email = new ResendOperatorEmail(
      this.config.get<string>('RESEND_API_KEY') ?? '',
      this.config.get<string>('SUPPORT_NOTIFY_FROM') ?? '',
    );
    return email.send(
      'Meitra AIチャット: 新しい会話が始まりました',
      [
        'ユーザーがAIチャットで新しい会話を始めました。',
        `内容は運営画面で確認してください: ${ADMIN_URL}`,
        `会話ID: ${conversationId}`,
      ].join('\n'),
    );
  }
}
