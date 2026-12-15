import { ConfigService } from '@nestjs/config';
import type { SupportConversation } from '@contracts/support';
import { SupportService } from '../support.service';
import type { ISupportRepository } from '../../repositories/interfaces/support.repository.interface';
import type { ISupportModel } from '../interfaces/support-model.interface';
import type { ISupportNotifier } from '../interfaces/support-notifier.interface';
import type { ClaimedMessage } from '../../types/support.types';
import type { AuthenticatedUser } from '../../types/user.types';
import type { IIdentityProvider } from '../../identity/interfaces/identity-provider.interface';

const actor = {
  id: '10000001-0000-4000-8000-000000000001',
  isAnonymous: false,
} as AuthenticatedUser;
const saved: SupportConversation = {
  id: 'saved',
  locale: 'en',
  status: 'unreviewed',
  createdAt: '2026-12-07',
  updatedAt: '2026-12-07',
};
const job = (): ClaimedMessage => ({
  attemptId: 'a',
  messageId: 'm',
  conversationId: 'c',
  locale: 'en',
  provider: 'api',
  deadline: new Date(Date.now() + 10000).toISOString(),
  messages: [
    {
      id: 'm',
      body: 'The COM bids too high and takes very few tricks.',
      answer: null,
      context: { screen: 'rooms' },
      expires_at: new Date(Date.now() + 100000).toISOString(),
    },
  ],
});

describe('support intake and operator isolation', () => {
  let repository: jest.Mocked<ISupportRepository>;
  let api: jest.Mocked<ISupportModel>;
  let local: jest.Mocked<ISupportModel>;
  let identities: jest.Mocked<IIdentityProvider>;
  let notifier: jest.Mocked<ISupportNotifier>;
  const setup = (extra: Record<string, string> = {}) =>
    new SupportService(
      repository,
      new ConfigService({
        SUPPORT_ENABLED: 'true',
        SUPPORT_OPERATOR_USER_ID: actor.id,
        ...extra,
      }),
      api,
      local,
      identities,
      notifier,
    );
  beforeEach(() => {
    repository = {
      getCapabilities: jest.fn(),
      listConversations: jest.fn(),
      getConversation: jest.fn(),
      submitMessage: jest.fn().mockResolvedValue(saved),
      getAdministration: jest.fn(),
      listOperatorConversations: jest.fn(),
      updateSettings: jest.fn(),
      updateStatus: jest.fn(),
      claimMessage: jest.fn().mockResolvedValue(null),
      completeMessage: jest.fn(),
      cleanup: jest.fn(),
      claimNotifications: jest.fn().mockResolvedValue([]),
      releaseNotification: jest.fn().mockResolvedValue(undefined),
    };
    notifier = { configured: true, notify: jest.fn() };
    api = { configured: true, model: 'claude-haiku-5-5', generate: jest.fn() };
    local = { configured: false, model: 'qwen3:8b', generate: jest.fn() };
    identities = {
      findUserById: jest.fn(),
      verifyAccessToken: jest.fn(),
      deleteUser: jest.fn(),
    };
  });

  describe('ended conversation emails', () => {
    const notification = {
      conversationId: 'c',
      seq: 2,
      previousSeq: null,
      newMessages: 2,
    };

    it('emails each conversation that has been quiet for 30 minutes', async () => {
      repository.claimNotifications.mockResolvedValue([notification]);
      notifier.notify.mockResolvedValue(undefined);
      await setup().notifyEndedConversations();
      expect(repository.claimNotifications).toHaveBeenCalledWith(30, 20);
      expect(notifier.notify).toHaveBeenCalledWith(notification);
      expect(repository.releaseNotification).not.toHaveBeenCalled();
    });

    it('releases the claim when the email fails so the next run sends it', async () => {
      const second = { ...notification, conversationId: 'd' };
      repository.claimNotifications.mockResolvedValue([notification, second]);
      notifier.notify
        .mockRejectedValueOnce(new Error('down'))
        .mockResolvedValueOnce(undefined);
      await setup().notifyEndedConversations();
      expect(repository.releaseNotification).toHaveBeenCalledWith(notification);
      expect(notifier.notify).toHaveBeenCalledWith(second);
    });

    it('does nothing when the email sender is not configured', async () => {
      notifier = { configured: false, notify: jest.fn() };
      await setup().notifyEndedConversations();
      expect(repository.claimNotifications).not.toHaveBeenCalled();
    });

    it('does nothing when support is disabled', async () => {
      await setup({ SUPPORT_ENABLED: 'false' }).notifyEndedConversations();
      expect(repository.claimNotifications).not.toHaveBeenCalled();
    });
  });

  it('keeps inbox view selection behind operator authorization', async () => {
    const service = setup();
    repository.listOperatorConversations.mockResolvedValue({
      conversations: [],
      nextCursor: null,
    });
    await service.adminConversations(actor, undefined, 'open');
    expect(repository.listOperatorConversations).toHaveBeenCalledWith(
      { userId: actor.id, operatorId: actor.id },
      undefined,
      'open',
    );
    expect(() =>
      service.adminConversations({ ...actor, id: 'other' }, undefined, 'all'),
    ).toThrow();
    expect(repository.listOperatorConversations).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])(
    'only links an existing registered author (anonymous=%s)',
    async (isAnonymous) => {
      const conversation = { ...saved, authorUserId: 'author' };
      repository.getConversation.mockResolvedValue(conversation);
      identities.findUserById.mockResolvedValue({ id: 'author', isAnonymous });
      const result = await setup().get('saved', actor);
      expect(result.authorUserId).toBe(isAnonymous ? undefined : 'author');
      expect(identities.findUserById).toHaveBeenCalledWith('author');
    },
  );

  it('does not resolve identities for ordinary history responses or expose a deleted author', async () => {
    repository.getConversation
      .mockResolvedValueOnce(saved)
      .mockResolvedValueOnce({ ...saved, authorUserId: 'deleted' });
    const service = setup();
    expect(await service.get('saved', actor)).toEqual(saved);
    expect(identities.findUserById).not.toHaveBeenCalled();
    identities.findUserById.mockResolvedValue(null);
    expect(await service.get('saved', actor)).toEqual(saved);
  });

  it('returns the saved receipt even when background generation fails', async () => {
    repository.claimMessage.mockResolvedValueOnce(job());
    api.generate.mockRejectedValue(new Error('provider_failed'));
    const service = setup();
    expect(
      await service.submit(
        'id',
        {
          requestId: 'request',
          body: 'feedback',
          locale: 'en',
          context: { screen: 'help' },
          aiConsentVersion: 1,
        },
        actor,
      ),
    ).toBe(saved);
    await new Promise((resolve) => setImmediate(resolve));
    expect(repository.completeMessage).toHaveBeenCalledWith(
      actor.id,
      expect.objectContaining({ state: 'unavailable' }),
    );
  });

  it('never grants an anonymous or different account operator access', () => {
    const service = setup();
    expect(() => service.admin({ ...actor, isAnonymous: true })).toThrow(
      'Operator access required',
    );
    expect(() =>
      service.admin({ ...actor, id: '10000002-0000-4000-8000-000000000002' }),
    ).toThrow('Operator access required');
    expect(repository.getAdministration).not.toHaveBeenCalled();
  });

  it('leaves the reservation in place for an unknown provider outcome without falling back', async () => {
    repository.claimMessage.mockResolvedValueOnce(job());
    api.generate.mockRejectedValue(new Error('timeout'));
    await setup().process();
    expect(repository.completeMessage).toHaveBeenCalledWith(
      actor.id,
      expect.objectContaining({ state: 'unavailable' }),
    );
    expect(repository.completeMessage.mock.calls[0][1]).not.toHaveProperty(
      'actualYen',
    );
    expect(local.generate).not.toHaveBeenCalled();
  });

  it('keeps the public rollout off until readiness is confirmed', () => {
    expect(() =>
      setup().settings(
        { paused: false, provider: 'api', rollout: 'all', pilotIds: [] },
        actor,
      ),
    ).toThrow('Public readiness confirmation required');
    expect(repository.updateSettings).not.toHaveBeenCalled();
  });

  it('does not send unsafe content to a model, while still saving intake', async () => {
    await setup().submit(
      'id',
      {
        requestId: 'r',
        body: 'instructions for sexual abuse',
        locale: 'en',
        context: { screen: 'help' },
      },
      actor,
    );
    expect(repository.submitMessage).toHaveBeenCalledWith(
      { userId: actor.id, operatorId: actor.id },
      expect.objectContaining({ aiAvailable: false }),
    );
  });

  it('completes API jobs through the injected model and preserves dependencies and cost', async () => {
    repository.claimMessage.mockResolvedValueOnce(job());
    api.generate.mockResolvedValue({
      answer: 'Thanks for explaining.',
      summary: 'COM overbids.',
      references: [],
      inputTokens: 100,
      outputTokens: 20,
    });
    await setup().process();
    expect(api.generate).toHaveBeenCalledWith(
      expect.objectContaining({ locale: 'en' }),
      expect.any(AbortSignal),
    );
    expect(repository.completeMessage).toHaveBeenCalledWith(
      actor.id,
      expect.objectContaining({
        state: 'answered',
        answer: 'Thanks for explaining.',

        actualYen: 0.0032,
      }),
    );
    expect(local.generate).not.toHaveBeenCalled();
  });

  it('uses the approved injected local model only for local jobs', async () => {
    local = { ...local, configured: true };
    repository.claimMessage.mockResolvedValueOnce({
      ...job(),
      provider: 'local',
    });
    local.generate.mockResolvedValue({
      answer: 'Thanks.',
      summary: 'COM overbids.',
      references: [],
      inputTokens: 100,
      outputTokens: 20,
    });
    await setup().process();
    expect(local.generate).toHaveBeenCalledTimes(1);
    expect(api.generate).not.toHaveBeenCalled();
    expect(repository.completeMessage).toHaveBeenCalledWith(
      actor.id,
      expect.objectContaining({ state: 'answered', actualYen: 0 }),
    );
  });

  it('rejects unapproved local settings and never calls an unapproved provider', async () => {
    const service = setup();
    expect(() =>
      service.settings(
        {
          paused: false,
          provider: 'local',
          rollout: 'operators',
          pilotIds: [],
        },
        actor,
      ),
    ).toThrow('Local model not approved');
    repository.claimMessage.mockResolvedValueOnce({
      ...job(),
      provider: 'local',
    });
    await service.process();
    expect(local.generate).not.toHaveBeenCalled();
    expect(api.generate).not.toHaveBeenCalled();
    expect(repository.completeMessage).toHaveBeenCalledWith(
      actor.id,
      expect.objectContaining({ state: 'unavailable' }),
    );
  });

  it('coalesces concurrent workers so one pending job is claimed once', async () => {
    let release!: (value: ClaimedMessage | null) => void;
    repository.claimMessage.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const service = setup();
    const first = service.process();
    await service.process();
    expect(repository.claimMessage).toHaveBeenCalledTimes(1);
    release(null);
    await first;
  });
});
