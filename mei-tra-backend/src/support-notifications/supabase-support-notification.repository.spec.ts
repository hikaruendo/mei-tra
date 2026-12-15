import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database.generated.types';
import { SupabaseSupportNotificationRepository } from './supabase-support-notification.repository';

describe('support notification persistence', () => {
  const rpc = jest.fn();
  const repository = new SupabaseSupportNotificationRepository({
    rpc,
  } as unknown as SupabaseClient<Database>);
  beforeEach(() => rpc.mockReset());

  it('claims with the idle time and maps the rows', async () => {
    rpc.mockResolvedValue({
      data: [
        { conversation_id: 'c', seq: 7, previous_seq: null, new_messages: 3 },
      ],
      error: null,
    });
    await expect(repository.claim(30, 20)).resolves.toEqual([
      { conversationId: 'c', seq: 7, previousSeq: null, newMessages: 3 },
    ]);
    expect(rpc).toHaveBeenCalledWith('support_claim_notifications', {
      p_idle: '30 minutes',
      p_limit: 20,
    });
  });

  it('releases only the seq it marked', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await repository.release({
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

  it('fails without exposing the database error', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'secret detail' } });
    await expect(repository.claim(30, 20)).rejects.toThrow(
      'support_notification_claim_failed',
    );
  });
});
