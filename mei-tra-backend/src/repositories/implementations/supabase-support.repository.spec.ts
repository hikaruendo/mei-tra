import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SupabaseSupportRepository } from './supabase-support.repository';
import { SupabaseService } from '../../database/supabase.service';

const actor = { userId: 'user', operatorId: 'operator' };
describe('support persistence boundary', () => {
  const rpc = jest.fn();
  const maybeSingle = jest.fn();
  const eq = jest.fn(() => ({ maybeSingle }));
  const select = jest.fn(() => ({ eq }));
  const from = jest.fn(() => ({ select }));
  const repository = new SupabaseSupportRepository({
    client: { rpc, from },
  } as unknown as SupabaseService);
  beforeEach(() => {
    rpc.mockReset();
    from.mockClear();
    select.mockClear();
    eq.mockClear();
    maybeSingle.mockReset();
  });

  it.each(['get', 'status'])(
    'adds the canonical author only after the operator %s RPC succeeds',
    async (action) => {
      rpc.mockResolvedValue({ data: { id: 'conversation' }, error: null });
      maybeSingle.mockResolvedValue({
        data: { user_id: 'author' },
        error: null,
      });
      const operator = { userId: 'operator', operatorId: 'operator' };
      const result =
        action === 'get'
          ? await repository.getConversation(operator, 'conversation')
          : await repository.updateStatus(operator, 'conversation', 'done');
      expect(result).toEqual({ id: 'conversation', authorUserId: 'author' });
      expect(from).toHaveBeenCalledWith('support_conversations');
      expect(select).toHaveBeenCalledWith('user_id');
      expect(eq).toHaveBeenCalledWith('id', 'conversation');
      expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(
        from.mock.invocationCallOrder[0],
      );
    },
  );

  it('does not load or expose author metadata to a regular player', async () => {
    rpc.mockResolvedValue({ data: { id: 'conversation' }, error: null });
    expect(await repository.getConversation(actor, 'conversation')).toEqual({
      id: 'conversation',
    });
    expect(from).not.toHaveBeenCalled();
  });

  it('does not query authors when the database rejects the actor', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { message: 'support:forbidden' },
    });
    await expect(
      repository.getConversation(
        { userId: 'operator', operatorId: 'operator' },
        'conversation',
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(from).not.toHaveBeenCalled();
  });

  it('omits the profile if the conversation is deleted between the authorized read and author lookup', async () => {
    rpc.mockResolvedValue({ data: { id: 'conversation' }, error: null });
    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(
      await repository.getConversation(
        { userId: 'operator', operatorId: 'operator' },
        'conversation',
      ),
    ).toEqual({ id: 'conversation' });
  });

  it('keeps consent and verified actor identity on the atomic submit RPC', async () => {
    const input = {
      conversationId: 'conversation',
      requestId: 'message',
      body: 'COM feels weak.',
      locale: 'en' as const,
      context: { screen: 'rooms' },
      aiConsentVersion: 1,
      aiAvailable: true,
      localAvailable: false,
      allowPublic: false,
    };
    rpc.mockResolvedValue({ data: { id: 'conversation' }, error: null });
    expect(await repository.submitMessage(actor, input)).toEqual({
      id: 'conversation',
    });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('support_command', {
      p_action: 'submit',
      p_actor: actor.userId,
      p_operator: actor.operatorId,
      p_data: input,
    });
  });

  it('keeps keyset paging precision and separates own history from the operator inbox', async () => {
    rpc.mockResolvedValue({
      data: { conversations: [], nextCursor: null },
      error: null,
    });
    const cursor = {
      id: 'last',
      updatedAt: '2026-12-07T12:00:00.123456+00:00',
    };
    await repository.listConversations(actor, cursor);
    await repository.listOperatorConversations(actor);
    expect(rpc.mock.calls[0][1]).toEqual({
      p_action: 'list',
      p_actor: 'user',
      p_operator: 'operator',
      p_data: { cursor },
    });
    expect(rpc.mock.calls[1][1]).toEqual({
      p_action: 'admin_list',
      p_actor: 'user',
      p_operator: 'operator',
      p_data: { cursor: null, includeDone: true },
    });
  });

  it('excludes done inquiries before paging only when requested by the operator view', async () => {
    rpc.mockResolvedValue({
      data: { conversations: [], nextCursor: null },
      error: null,
    });
    await repository.listOperatorConversations(actor, undefined, 'open');
    expect(rpc).toHaveBeenCalledWith(
      'support_command',
      expect.objectContaining({
        p_action: 'admin_list',
        p_data: { cursor: null, includeDone: false },
      }),
    );
  });

  it('claims and completes background work without acting as a user or refunding unknown costs', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await repository.claimMessage('operator', {
      reservationYen: 1,
      model: 'api',
      localModel: 'local',
      aiAvailable: true,
      localAvailable: false,
      allowPublic: false,
    });
    await repository.completeMessage('operator', {
      attemptId: 'attempt',
      messageId: 'message',
      state: 'unavailable',

      expiresAt: '2090-01-01',
    });
    expect(rpc.mock.calls[0][1]).toMatchObject({
      p_action: 'claim',
      p_actor: undefined,
      p_operator: 'operator',
    });
    expect(rpc.mock.calls[1][1]).toMatchObject({
      p_action: 'complete',
      p_actor: undefined,
      p_operator: 'operator',
      p_data: { state: 'unavailable' },
    });
    expect(rpc.mock.calls[1][1].p_data).not.toHaveProperty('actualYen');
  });

  it.each([
    ['support:consent_required', 'P0001', BadRequestException],
    ['support:forbidden', 'P0001', ForbiddenException],
    ['private database detail', 'XX000', ServiceUnavailableException],
  ])(
    'maps %s without exposing database text',
    async (message, code, Exception) => {
      rpc.mockResolvedValue({ data: null, error: { message, code } });
      await expect(repository.getCapabilities(actor)).rejects.toThrow(
        Exception,
      );
      await expect(repository.getCapabilities(actor)).rejects.not.toThrow(
        message,
      );
    },
  );

  it('claims quiet conversations with the idle time and maps the rows', async () => {
    rpc.mockResolvedValue({
      data: [
        { conversation_id: 'c', seq: 7, previous_seq: null, new_messages: 3 },
      ],
      error: null,
    });
    await expect(repository.claimNotifications(30, 20)).resolves.toEqual([
      { conversationId: 'c', seq: 7, previousSeq: null, newMessages: 3 },
    ]);
    expect(rpc).toHaveBeenCalledWith('support_claim_notifications', {
      p_idle: '30 minutes',
      p_limit: 20,
    });
  });

  it('releases a claim only for the seq it marked', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await repository.releaseNotification({
      conversationId: 'c',
      seq: 7,
      previousSeq: 4,
      newMessages: 3,
    });
    expect(rpc).toHaveBeenCalledWith('support_release_notification', {
      p_conversation_id: 'c',
      p_seq: 7,
      p_previous_seq: 4,
    });
  });
});
