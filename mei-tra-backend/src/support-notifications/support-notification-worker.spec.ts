import { SupportNotificationWorker } from './support-notification-worker';
import { ResendSupportNotifier } from './resend-support-notifier';
import type { ResendOperatorEmail } from '../adapters/resend-operator-email';
import type { ISupportNotificationRepository } from './interfaces/support-notification.repository.interface';
import type { ISupportNotifier } from './interfaces/support-notifier.interface';

const notification = (conversationId: string) => ({
  conversationId,
  seq: 2,
  previousSeq: null,
  newMessages: 2,
});

describe('support conversation emails', () => {
  let repository: jest.Mocked<ISupportNotificationRepository>;
  let notifier: jest.Mocked<ISupportNotifier>;
  beforeEach(() => {
    repository = {
      claim: jest.fn().mockResolvedValue([]),
      release: jest.fn().mockResolvedValue(undefined),
    };
    notifier = { notify: jest.fn().mockResolvedValue(undefined) };
  });

  it('emails each conversation quiet for 30 minutes until none are left', async () => {
    repository.claim
      .mockResolvedValueOnce([notification('a'), notification('b')])
      .mockResolvedValueOnce([]);
    await expect(
      new SupportNotificationWorker(repository, notifier).run(),
    ).resolves.toEqual({ sent: 2, failed: 0 });
    expect(repository.claim).toHaveBeenCalledWith(30, 20);
    expect(repository.release).not.toHaveBeenCalled();
  });

  it('releases a failed email for the next run and stops claiming', async () => {
    repository.claim.mockResolvedValue([notification('a'), notification('b')]);
    notifier.notify.mockRejectedValueOnce(new Error('down'));
    await expect(
      new SupportNotificationWorker(repository, notifier).run(),
    ).resolves.toEqual({ sent: 1, failed: 1 });
    expect(repository.release).toHaveBeenCalledWith(notification('a'));
    expect(repository.claim).toHaveBeenCalledTimes(1);
  });

  it('hands back the claims it has no time to send', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(0);
    repository.claim.mockResolvedValue([
      notification('a'),
      notification('b'),
      notification('c'),
    ]);
    notifier.notify.mockImplementation(() => {
      clock.mockReturnValue(90_000);
      return Promise.resolve();
    });
    await expect(
      new SupportNotificationWorker(repository, notifier).run(),
    ).resolves.toEqual({ sent: 1, failed: 0 });
    expect(repository.release.mock.calls).toEqual([
      [notification('b')],
      [notification('c')],
    ]);
    clock.mockRestore();
  });

  it('logs a fixed code when a failed email cannot be handed back', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    repository.claim.mockResolvedValue([notification('a')]);
    notifier.notify.mockRejectedValue(new Error('down'));
    repository.release.mockRejectedValue(new Error('db down'));
    await expect(
      new SupportNotificationWorker(repository, notifier).run(),
    ).resolves.toEqual({ sent: 0, failed: 1 });
    expect(log).toHaveBeenCalledWith('support_notification_release_failed');
    log.mockRestore();
  });

  it('puts the conversation id, count and admin link in the email, without message text', async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    await new ResendSupportNotifier({
      send,
    } as unknown as ResendOperatorEmail).notify(notification('conv-1'));
    const text = send.mock.calls[0][1] as string;
    expect(text).toContain('conv-1');
    expect(text).toContain('2件');
    expect(text).toContain('https://meitra.kando1.com/ja/support/admin');
  });
});
