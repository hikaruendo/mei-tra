import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  HttpException,
} from '@nestjs/common';
import type {
  SupportAdministration,
  SupportCapabilities,
  SupportConversation,
  SupportConversationCursor,
  SupportConversationPage,
  SupportInboxView,
  SupportSettings,
  SupportStatus,
} from '@contracts/support';
import { SupabaseService } from '../../database/supabase.service';
import type { Json } from '../../types/database.generated.types';
import type {
  ClaimedMessage,
  SupportActor,
  SupportClaimOptions,
  SupportCompletion,
  SupportNotification,
  SupportStoredSubmission,
} from '../../types/support.types';
import type { ISupportRepository } from '../interfaces/support.repository.interface';

@Injectable()
export class SupabaseSupportRepository implements ISupportRepository {
  constructor(private readonly database: SupabaseService) {}

  getCapabilities(actor: SupportActor): Promise<SupportCapabilities> {
    return this.command('capabilities', actor.userId, actor.operatorId);
  }

  listConversations(
    actor: SupportActor,
    cursor?: SupportConversationCursor,
  ): Promise<SupportConversationPage> {
    return this.command('list', actor.userId, actor.operatorId, {
      cursor: cursor ?? null,
    });
  }

  async getConversation(
    actor: SupportActor,
    conversationId: string,
  ): Promise<SupportConversation> {
    const conversation = await this.command<SupportConversation>(
      'get',
      actor.userId,
      actor.operatorId,
      {
        conversationId,
      },
    );
    return this.withOperatorAuthor(actor, conversation);
  }

  submitMessage(
    actor: SupportActor,
    input: SupportStoredSubmission,
  ): Promise<SupportConversation> {
    return this.command('submit', actor.userId, actor.operatorId, { ...input });
  }

  getAdministration(actor: SupportActor): Promise<SupportAdministration> {
    return this.command('admin', actor.userId, actor.operatorId);
  }

  listOperatorConversations(
    actor: SupportActor,
    cursor?: SupportConversationCursor,
    view: SupportInboxView = 'all',
  ): Promise<SupportConversationPage> {
    return this.command('admin_list', actor.userId, actor.operatorId, {
      cursor: cursor ?? null,
      includeDone: view === 'all',
    });
  }

  updateSettings(
    actor: SupportActor,
    settings: SupportSettings,
  ): Promise<SupportAdministration> {
    return this.command('settings', actor.userId, actor.operatorId, {
      ...settings,
    });
  }

  async updateStatus(
    actor: SupportActor,
    conversationId: string,
    status: SupportStatus,
  ): Promise<SupportConversation> {
    const conversation = await this.command<SupportConversation>(
      'status',
      actor.userId,
      actor.operatorId,
      {
        conversationId,
        status,
      },
    );
    return this.withOperatorAuthor(actor, conversation);
  }

  private async withOperatorAuthor(
    actor: SupportActor,
    conversation: SupportConversation,
  ): Promise<SupportConversation> {
    // The RPC above authorizes the account and conversation before this read.
    // Derive the link from the canonical owner; never copy it into messages or AI input.
    if (!actor.operatorId || actor.userId !== actor.operatorId)
      return conversation;
    const { data, error } = await this.database.client
      .from('support_conversations')
      .select('user_id')
      .eq('id', conversation.id)
      .maybeSingle();
    if (error)
      throw new ServiceUnavailableException('Support storage unavailable');
    return data
      ? { ...conversation, authorUserId: data.user_id }
      : conversation;
  }

  claimMessage(
    operatorId: string | null,
    input: SupportClaimOptions,
  ): Promise<ClaimedMessage | null> {
    return this.command('claim', null, operatorId, { ...input });
  }

  async completeMessage(
    operatorId: string | null,
    input: SupportCompletion,
  ): Promise<void> {
    await this.command('complete', null, operatorId, { ...input });
  }

  async cleanup(operatorId: string | null): Promise<void> {
    await this.command('cleanup', null, operatorId);
  }

  async claimNotifications(
    idleMinutes: number,
    limit: number,
  ): Promise<SupportNotification[]> {
    const { data, error } = await this.database.client.rpc(
      'support_claim_notifications',
      { p_idle: `${idleMinutes} minutes`, p_limit: limit },
    );
    if (error)
      throw new ServiceUnavailableException('Support storage unavailable');
    return (data ?? []).map((row) => ({
      conversationId: row.conversation_id,
      seq: row.seq,
      previousSeq: row.previous_seq,
      newMessages: row.new_messages,
    }));
  }

  async releaseNotification(notification: SupportNotification): Promise<void> {
    const { error } = await this.database.client.rpc(
      'support_release_notification',
      {
        p_conversation_id: notification.conversationId,
        p_seq: notification.seq,
        p_previous_seq: notification.previousSeq,
      },
    );
    if (error)
      throw new ServiceUnavailableException('Support storage unavailable');
  }

  private async command<T>(
    action: string,
    actor: string | null,
    operator: string | null,
    data: Record<string, unknown> = {},
  ): Promise<T> {
    const { data: value, error } = await this.database.client.rpc(
      'support_command',
      {
        p_action: action,
        p_actor: actor ?? undefined,
        p_operator: operator ?? undefined,
        p_data: data as Json,
      },
    );
    if (error) {
      if (error.message.includes('support:unauthorized'))
        throw new UnauthorizedException('Account unavailable');
      if (error.message.includes('support:forbidden'))
        throw new ForbiddenException('Support access denied');
      if (error.message.includes('support:not_found'))
        throw new NotFoundException('Conversation unavailable');
      if (error.message.includes('support:conflict'))
        throw new ConflictException('Request id already used');
      if (error.message.includes('support:rate_limited'))
        throw new HttpException('Please wait before sending again', 429);
      if (
        error.message.includes('support:consent_required') ||
        error.message.includes('support:invalid') ||
        ['23514', '22P02'].includes(error.code)
      )
        throw new BadRequestException('Invalid support request');
      // Never put Postgres details (which can contain the submitted text) in error logs.
      throw new ServiceUnavailableException('Support storage unavailable');
    }
    return value as T;
  }
}
