import { ConfigService } from '@nestjs/config';
import { ResendSupportNotifier } from './resend-support-notifier';

describe('support conversation emails', () => {
  const notification = {
    conversationId: 'conversation-1',
    seq: 5,
    previousSeq: 3,
    newMessages: 2,
  };

  it('is off until both the Resend key and the sender are set', () => {
    expect(
      new ResendSupportNotifier(new ConfigService({ RESEND_API_KEY: 'k' }))
        .configured,
    ).toBe(false);
    expect(
      new ResendSupportNotifier(
        new ConfigService({ RESEND_API_KEY: 'k', SUPPORT_NOTIFY_FROM: 'f' }),
      ).configured,
    ).toBe(true);
  });

  it('sends the conversation id and admin link to the operator, without message text', async () => {
    const notifier = new ResendSupportNotifier(
      new ConfigService({
        RESEND_API_KEY: 'test-key',
        SUPPORT_NOTIFY_FROM: 'support@example.invalid',
        FRONTEND_URL_PROD: 'https://meitra.example.invalid/',
      }),
    );
    const request = jest.fn().mockResolvedValue(new Response('{}'));
    notifier.request = request;
    await notifier.notify(notification);
    const [url, options] = request.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(options.body as string) as {
      to: string[];
      from: string;
      text: string;
    };
    expect(url).toBe('https://api.resend.com/emails');
    expect(body.to).toEqual(['contact@kando1.com']);
    expect(body.from).toBe('support@example.invalid');
    expect(body.text).toContain('conversation-1');
    expect(body.text).toContain('2件');
    expect(body.text).toContain(
      'https://meitra.example.invalid/ja/support/admin',
    );
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('fails when Resend rejects the email', async () => {
    const notifier = new ResendSupportNotifier(
      new ConfigService({ RESEND_API_KEY: 'k', SUPPORT_NOTIFY_FROM: 'f' }),
    );
    notifier.request = jest
      .fn()
      .mockResolvedValue(new Response('{}', { status: 422 }));
    await expect(notifier.notify(notification)).rejects.toThrow(
      'support_notification_failed',
    );
  });
});
