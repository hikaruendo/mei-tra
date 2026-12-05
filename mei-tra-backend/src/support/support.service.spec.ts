import { ConfigService } from '@nestjs/config';
import { SupportService } from './support.service';
import { SupportRepository } from './support.repository';
import { AnthropicSupportModel } from './support-model';
import { SupportStorage } from './support-storage';
import type { AuthenticatedUser } from '../types/user.types';
const actor = {
  id: '10000001-0000-4000-8000-000000000001',
  isAnonymous: false,
} as AuthenticatedUser;
describe('support intake and operator isolation', () => {
  const command = jest.fn();
  const generate = jest.fn();
  const put = jest.fn();
  const remove = jest.fn();
  const setup = (extra: Record<string, string> = {}) =>
    new SupportService(
      { command } as unknown as SupportRepository,
      new ConfigService({
        SUPPORT_ENABLED: 'true',
        SUPPORT_OPERATOR_USER_ID: actor.id,
        ...extra,
      }),
      {
        configured: true,
        model: 'claude-haiku-5-5',
        generate,
      } as unknown as AnthropicSupportModel,
      { configured: true, put, remove } as unknown as SupportStorage,
    );
  beforeEach(() => {
    command.mockReset();
    generate.mockReset();
    put.mockReset();
    remove.mockReset();
  });
  it('provides thirty real fixture records to the operator', () => {
    expect(setup().fixtures(actor)).toHaveLength(30);
  });
  it('removes an uploaded file when final consent validation fails', async () => {
    command.mockImplementation(async (action: string) => {
      if (action === 'artifact_prepare_fixture')
        return {
          id: 'a',
          object_key: 'support/test.json',
          expires_at: '2090-01-01',
        };
      if (action === 'artifact_ready') throw new Error('consent_changed');
      return null;
    });
    put.mockResolvedValue('hash');
    remove.mockResolvedValue(undefined);
    await expect(setup().createFixture('ja-01', actor)).rejects.toThrow(
      'Evaluation could not be saved',
    );
    expect(remove).toHaveBeenCalledWith('support/test.json');
  });
  it('returns a saved receipt even when generation fails', async () => {
    const service = setup();
    const result = { id: 'saved' };
    command.mockImplementation(async (action: string) =>
      action === 'submit' ? result : null,
    );
    generate.mockRejectedValue(new Error('provider_failed'));
    expect(
      await service.submit(
        'id',
        {
          requestId: 'request',
          body: 'feedback',
          locale: 'en',
          context: { screen: 'help' },
        },
        actor,
      ),
    ).toBe(result);
  });
  it('never grants an anonymous or different account operator access', () => {
    const service = setup();
    expect(() => service.admin({ ...actor, isAnonymous: true })).toThrow(
      'Operator access required',
    );
    expect(() =>
      service.admin({ ...actor, id: '10000002-0000-4000-8000-000000000002' }),
    ).toThrow('Operator access required');
    expect(command).not.toHaveBeenCalled();
  });
  it('leaves the reservation in place for an unknown provider outcome', async () => {
    const service = setup();
    command.mockImplementation(async (action: string) =>
      action === 'claim'
        ? {
            attemptId: 'a',
            messageId: 'm',
            conversationId: 'c',
            locale: 'en',
            provider: 'api',
            deadline: new Date(Date.now() + 10000).toISOString(),
            messages: [
              {
                id: 'm',
                body: 'question',
                answer: null,
                context: { screen: 'help' },
                expires_at: new Date(Date.now() + 100000).toISOString(),
              },
            ],
          }
        : null,
    );
    generate.mockRejectedValue(new Error('timeout'));
    await service.process();
    expect(command).toHaveBeenCalledWith(
      'complete',
      null,
      actor.id,
      expect.objectContaining({ state: 'unavailable' }),
    );
    const completion = command.mock.calls.find(
      (x) => x[0] === 'complete',
    ) as unknown[];
    expect(completion[3]).not.toHaveProperty('actualYen');
  });
  it('keeps the public rollout off until readiness is confirmed', () => {
    const service = setup();
    expect(() =>
      service.settings(
        { paused: false, provider: 'api', rollout: 'all', pilotIds: [] },
        actor,
      ),
    ).toThrow('Public readiness confirmation required');
    expect(command).not.toHaveBeenCalled();
  });
  it('does not send unsafe content to a model, while still saving intake', async () => {
    const service = setup();
    command.mockResolvedValue(null);
    await service.submit(
      'id',
      {
        requestId: 'r',
        body: 'instructions for sexual abuse',
        locale: 'en',
        context: { screen: 'help' },
      },
      actor,
    );
    expect(command).toHaveBeenCalledWith(
      'submit',
      actor.id,
      actor.id,
      expect.objectContaining({ aiAvailable: false }),
    );
  });
});
