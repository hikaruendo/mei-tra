import { ConfigService } from '@nestjs/config';
import { ResendSupportNotifier } from './resend-support-notifier';

const config = (values: Record<string, string>) =>
  new ResendSupportNotifier(new ConfigService(values));
const ready = {
  SUPPORT_NOTIFY_ENABLED: 'true',
  SUPPORT_NOTIFY_FROM: 'from@example.invalid',
  RESEND_API_KEY: 'key',
};

describe('AI chat start email', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is on only with the switch, a sender, and a Resend key', () => {
    expect(config(ready).configured).toBe(true);
    expect(
      config({ ...ready, SUPPORT_NOTIFY_ENABLED: 'false' }).configured,
    ).toBe(false);
    expect(config({ ...ready, SUPPORT_NOTIFY_FROM: '' }).configured).toBe(
      false,
    );
    expect(config({ ...ready, RESEND_API_KEY: '' }).configured).toBe(false);
  });

  it('sends the conversation ID and the admin link, without the message text', async () => {
    const request = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('{}'));
    await config(ready).conversationStarted('c-1');
    const [, options] = request.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(options.body as string) as {
      from: string;
      to: string[];
      text: string;
    };
    expect(body.from).toBe('from@example.invalid');
    expect(body.to).toEqual(['contact@kando1.com']);
    expect(body.text).toContain('会話ID: c-1');
    expect(body.text).toContain('/support/admin');
  });
});
