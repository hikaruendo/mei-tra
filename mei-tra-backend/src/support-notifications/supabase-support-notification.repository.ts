import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database.generated.types';
import type { SupportNotification } from '../types/support.types';
import type { ISupportNotificationRepository } from './interfaces/support-notification.repository.interface';

export class SupabaseSupportNotificationRepository
  implements ISupportNotificationRepository
{
  constructor(private readonly client: SupabaseClient<Database>) {}

  async claim(
    idleMinutes: number,
    limit: number,
  ): Promise<SupportNotification[]> {
    const { data, error } = await this.client.rpc(
      'support_claim_notifications',
      { p_idle: `${idleMinutes} minutes`, p_limit: limit },
    );
    if (error) throw new Error('support_notification_claim_failed');
    return (data ?? []).map((row) => ({
      conversationId: row.conversation_id,
      seq: row.seq,
      previousSeq: row.previous_seq ?? null,
      newMessages: row.new_messages,
    }));
  }

  async release(notification: SupportNotification): Promise<void> {
    const { error } = await this.client.rpc('support_release_notification', {
      p_conversation_id: notification.conversationId,
      p_seq: notification.seq,
      p_previous_seq: notification.previousSeq ?? undefined,
    });
    if (error) throw new Error('support_notification_release_failed');
  }
}
