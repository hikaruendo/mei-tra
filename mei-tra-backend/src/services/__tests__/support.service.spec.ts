import { Logger } from '@nestjs/common';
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
      getStatusUpdates: jest.fn().mockResolvedValue({ count: 2 }),
      markStatusSeen: jest.fn().mockResolvedValue(undefined),
      submitMessage: jest.fn().mockResolvedValue(saved),
      getAdministration: jest.fn(),
      listOperatorConversations: jest.fn(),
      updateSettings: jest.fn(),
      updateStatus: jest.fn(),
      claimMessage: jest.fn().mockResolvedValue(null),
      completeMessage: jest.fn(),
      cleanup: jest.fn(),
    };
    api = { configured: true, model: 'claude-haiku-5-5', generate: jest.fn() };
    local = { configured: false, model: 'qwen3:8b', generate: jest.fn() };
    identities = {
      findUserById: jest.fn(),
      verifyAccessToken: jest.fn(),
      deleteUser: jest.fn(),
    };
    notifier = {
      configured: true,
      conversationStarted: jest.fn().mockResolvedValue(undefined),
    };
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

  it('clears the update mark only when the owner opens the conversation', async () => {
    const service = setup();
    repository.getConversation
      .mockResolvedValueOnce({ ...saved, owned: true })
      .mockResolvedValueOnce({ ...saved, owned: false });
    await service.get('saved', actor);
    expect(repository.markStatusSeen).toHaveBeenCalledWith(
      { userId: actor.id, operatorId: actor.id },
      'saved',
    );
    await service.get('saved', actor);
    expect(repository.markStatusSeen).toHaveBeenCalledTimes(1);
  });

  it('still returns the conversation if clearing the update mark fails', async () => {
    repository.getConversation.mockResolvedValue({ ...saved, owned: true });
    repository.markStatusSeen.mockRejectedValue(new Error('down'));
    await expect(setup().get('saved', actor)).resolves.toMatchObject({
      id: saved.id,
    });
  });

  it('reports no updates while support is switched off', async () => {
    expect(await setup().updates(actor)).toEqual({ count: 2 });
    expect(await setup({ SUPPORT_ENABLED: 'false' }).updates(actor)).toEqual({
      count: 0,
    });
    expect(repository.getStatusUpdates).toHaveBeenCalledTimes(1);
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

  describe('operator email when a chat starts', () => {
    const player = {
      id: '20000002-0000-4000-8000-000000000002',
      isAnonymous: false,
    } as AuthenticatedUser;
    const message = (id: string) => ({
      id,
      body: 'b',
      context: { screen: 'rooms' as const },
      answer: null,
      summary: null,
      state: 'pending' as const,
      createdAt: '2026-12-16',
      expiresAt: '2027-03-16',
    });
    const submit = (by: AuthenticatedUser) =>
      setup().submit(
        'c',
        {
          requestId: 'r',
          body: 'b',
          locale: 'ja',
          context: { screen: 'rooms' },
        },
        by,
      );
    const flush = () => new Promise((resolve) => setImmediate(resolve));

    it('emails the operator for the first message of a conversation', async () => {
      repository.submitMessage.mockResolvedValue({
        ...saved,
        id: 'c',
        messages: [message('r')],
      });
      await submit(player);
      expect(notifier.conversationStarted).toHaveBeenCalledWith('c');
    });

    it('stays quiet for later messages, the operator, and when email is off', async () => {
      repository.submitMessage.mockResolvedValue({
        ...saved,
        messages: [message('a'), message('r')],
      });
      await submit(player);
      repository.submitMessage.mockResolvedValue({
        ...saved,
        messages: [message('r')],
      });
      await submit(actor);
      notifier = { ...notifier, configured: false };
      await submit(player);
      expect(notifier.conversationStarted).not.toHaveBeenCalled();
    });

    it('returns the saved message even when the email fails', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      notifier.conversationStarted.mockRejectedValue(new Error('down'));
      const conversation = { ...saved, messages: [message('r')] };
      repository.submitMessage.mockResolvedValue(conversation);
      await expect(submit(player)).resolves.toBe(conversation);
      await flush();
      expect(warn).toHaveBeenCalledWith('support_notification_failed');
      warn.mockRestore();
    });

    it('emails a resent first message only once', async () => {
      const service = setup();
      repository.submitMessage.mockResolvedValue({
        ...saved,
        id: 'c',
        messages: [message('r')],
      });
      const input = {
        requestId: 'r',
        body: 'b',
        locale: 'ja' as const,
        context: { screen: 'rooms' },
      };
      await service.submit('c', input, player);
      await service.submit('c', input, player);
      expect(notifier.conversationStarted).toHaveBeenCalledTimes(1);
    });

    it('sends at most 20 emails an hour, then logs and resumes', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
      const service = setup();
      const start = async (id: string) => {
        repository.submitMessage.mockResolvedValueOnce({
          ...saved,
          id,
          messages: [message('r')],
        });
        await service.submit(
          id,
          {
            requestId: 'r',
            body: 'b',
            locale: 'ja',
            context: { screen: 'rooms' },
          },
          player,
        );
      };
      for (let i = 0; i < 21; i += 1) await start(`c${i}`);
      expect(notifier.conversationStarted).toHaveBeenCalledTimes(20);
      expect(warn).toHaveBeenCalledWith('support_notification_suppressed');
      now.mockReturnValue(1_000_000 + 60 * 60 * 1000);
      await start('later');
      expect(notifier.conversationStarted).toHaveBeenLastCalledWith('later');
      now.mockRestore();
      warn.mockRestore();
    });
  });
});
