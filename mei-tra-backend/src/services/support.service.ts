import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import type {
  SupportCapabilities,
  SupportConversation,
  SupportInboxView,
  SupportConversationCursor,
  SupportSettings,
  SupportStatus,
  SupportStatusUpdates,
  SupportSubmission,
} from '@contracts/support';
import type { AuthenticatedUser } from '../types/user.types';
import type { IIdentityProvider } from '../identity/interfaces/identity-provider.interface';
import type { ISupportRepository } from '../repositories/interfaces/support.repository.interface';
import type { ISupportModel } from './interfaces/support-model.interface';
import type { ISupportNotifier } from './interfaces/support-notifier.interface';
import { buildSupportInput, validReferences } from '../domain/support-prompt';
import { safeSupportContent } from '../domain/support-content';
import type { GenerationResult, SupportActor } from '../types/support.types';

// Guests can open new chats from fresh anonymous accounts, so cap the operator emails per backend process.
const NOTIFY_LIMIT = 20;
const NOTIFY_WINDOW_MS = 60 * 60 * 1000;

@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);
  private warningAt = 0;
  private processing = false;
  private maintaining = false;
  private readonly notifiedAt = new Map<string, number>();

  constructor(
    @Inject('ISupportRepository')
    private readonly repository: ISupportRepository,
    private readonly config: ConfigService,
    @Inject('ISupportApiModel')
    private readonly api: ISupportModel,
    @Inject('ISupportLocalModel')
    private readonly local: ISupportModel,
    @Inject('IIdentityProvider')
    private readonly identities: IIdentityProvider,
    @Inject('ISupportNotifier')
    private readonly notifier: ISupportNotifier,
  ) {}

  private get enabled() {
    return this.config.get<string>('SUPPORT_ENABLED') === 'true';
  }

  private get operator(): string | null {
    const id = this.config.get<string>('SUPPORT_OPERATOR_USER_ID') || '';
    return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      id,
    )
      ? id
      : null;
  }

  private get rate() {
    const n = Number(this.config.get<string>('SUPPORT_YEN_PER_USD') || '160');
    return Number.isFinite(n) && n >= 100 && n <= 1000 ? n : 1000;
  }

  private get modelConfigured() {
    return this.api.configured && this.api.model === 'claude-haiku-5-5';
  }

  private get localConfigured() {
    return this.local.configured;
  }

  private get publicReady() {
    return this.config.get<string>('SUPPORT_PUBLIC_READY') === 'true';
  }

  private reservation() {
    return ((16000 * 0.1 + 1200 * 0.5) / 1000000) * this.rate;
  }

  private actual(result: GenerationResult) {
    return (
      ((result.inputTokens * 0.1 + result.outputTokens * 0.5) / 1000000) *
      this.rate
    );
  }

  private actor(user: AuthenticatedUser): SupportActor {
    return { userId: user.id, operatorId: this.operator };
  }

  private requireOperator(user: AuthenticatedUser) {
    if (user.isAnonymous || !this.operator || user.id !== this.operator)
      throw new ForbiddenException('Operator access required');
  }

  async capabilities(user: AuthenticatedUser): Promise<SupportCapabilities> {
    const operator = Boolean(
      this.operator && user.id === this.operator && !user.isAnonymous,
    );
    if (!this.enabled) return { available: false, operator };
    return this.repository.getCapabilities(this.actor(user));
  }

  list(user: AuthenticatedUser, cursor?: SupportConversationCursor) {
    return this.repository.listConversations(this.actor(user), cursor);
  }

  async updates(user: AuthenticatedUser): Promise<SupportStatusUpdates> {
    if (!this.enabled) return { count: 0 };
    return this.repository.getStatusUpdates(this.actor(user));
  }

  async get(id: string, user: AuthenticatedUser) {
    const actor = this.actor(user);
    const conversation = await this.repository.getConversation(actor, id);
    if (conversation.owned)
      await this.repository.markStatusSeen(actor, id).catch(() => {
        this.logger.warn('Failed to clear a support status update');
      });
    return this.withPublicProfile(conversation);
  }

  async submit(id: string, input: SupportSubmission, user: AuthenticatedUser) {
    if (!this.enabled) throw new NotFoundException('Support unavailable');
    const result = await this.repository.submitMessage(this.actor(user), {
      ...input,
      conversationId: id,
      aiAvailable: this.modelConfigured && safeSupportContent(input.body),
      localAvailable: this.localConfigured && safeSupportContent(input.body),
      allowPublic: this.publicReady,
    });
    void this.process().catch(() => undefined);
    if (result.messages?.length === 1 && user.id !== this.operator)
      this.notifyStarted(result.id);
    return result;
  }

  private notifyStarted(conversationId: string) {
    if (!this.notifier.configured) return;
    const now = Date.now();
    for (const [id, at] of this.notifiedAt)
      if (now - at >= NOTIFY_WINDOW_MS) this.notifiedAt.delete(id);
    if (this.notifiedAt.has(conversationId)) return;
    if (this.notifiedAt.size >= NOTIFY_LIMIT) {
      this.logger.warn('support_notification_suppressed');
      return;
    }
    this.notifiedAt.set(conversationId, now);
    void this.notifier
      .conversationStarted(conversationId)
      .catch(() => this.logger.warn('support_notification_failed'));
  }

  admin(user: AuthenticatedUser) {
    this.requireOperator(user);
    return this.repository.getAdministration(this.actor(user));
  }

  adminConversations(
    user: AuthenticatedUser,
    cursor?: SupportConversationCursor,
    view: SupportInboxView = 'all',
  ) {
    this.requireOperator(user);
    return this.repository.listOperatorConversations(
      this.actor(user),
      cursor,
      view,
    );
  }

  settings(settings: SupportSettings, user: AuthenticatedUser) {
    this.requireOperator(user);
    if (settings.rollout !== 'operators' && !this.publicReady)
      throw new BadRequestException('Public readiness confirmation required');
    if (settings.provider === 'local') {
      try {
        this.localModel();
      } catch {
        throw new BadRequestException('Local model not approved');
      }
    }
    return this.repository.updateSettings(this.actor(user), settings);
  }

  async status(id: string, status: SupportStatus, user: AuthenticatedUser) {
    this.requireOperator(user);
    const conversation = await this.repository.updateStatus(
      this.actor(user),
      id,
      status,
    );
    return this.withPublicProfile(conversation);
  }

  private async withPublicProfile(
    conversation: SupportConversation,
  ): Promise<SupportConversation> {
    if (!conversation.authorUserId) return conversation;
    const identity = await this.identities.findUserById(
      conversation.authorUserId,
    );
    // Public player profiles are available only for registered, existing accounts.
    if (identity && !identity.isAnonymous) return conversation;
    const visible = { ...conversation };
    delete visible.authorUserId;
    return visible;
  }

  @Interval(1000)
  async process(): Promise<void> {
    if (!this.enabled || this.processing) return;
    this.processing = true;
    try {
      const job = await this.repository.claimMessage(this.operator, {
        reservationYen: this.reservation(),
        model: this.api.model,
        localModel: this.local.model,
        aiAvailable: this.modelConfigured,
        localAvailable: this.localConfigured,
        allowPublic: this.publicReady,
      });
      if (!job) return;
      const remaining = new Date(job.deadline).getTime() - Date.now();
      const expiresAt = new Date(
        Math.min(...job.messages.map((m) => new Date(m.expires_at).getTime())),
      ).toISOString();
      try {
        if (remaining <= 0) throw new Error('expired');
        const input = buildSupportInput(
          job.locale,
          job.messages,
          job.redactions,
        );
        const model = job.provider === 'api' ? this.api : this.localModel();
        const result = await model.generate(
          input,
          AbortSignal.timeout(remaining),
        );
        const actualYen = job.provider === 'api' ? this.actual(result) : 0;
        if (
          !safeSupportContent(result.answer) ||
          !validReferences(result.references, job.locale)
        )
          throw new Error('invalid_references');
        await this.repository.completeMessage(this.operator, {
          attemptId: job.attemptId,
          messageId: job.messageId,
          state: 'answered',
          answer: result.answer,
          summary: result.summary,
          expiresAt,
          actualYen,
        });
      } catch {
        // Unknown/invalid provider outcomes retain their reservation; never silently retry.
        await this.repository.completeMessage(this.operator, {
          attemptId: job.attemptId,
          messageId: job.messageId,
          state: 'unavailable',
          expiresAt,
        });
      }
    } catch {
      this.warn();
    } finally {
      this.processing = false;
    }
  }

  private localModel() {
    if (!this.local.configured) throw new Error('local_not_approved');
    return this.local;
  }

  @Interval(10000)
  async maintenance(): Promise<void> {
    if (!this.enabled || this.maintaining) return;
    this.maintaining = true;
    try {
      await this.repository.cleanup(this.operator);
    } catch {
      this.warn();
    } finally {
      this.maintaining = false;
    }
  }

  private warn() {
    if (Date.now() - this.warningAt > 300000) {
      this.warningAt = Date.now();
      this.logger.warn(
        'Support background operation unavailable; pending work will be checked again',
      );
    }
  }
}
