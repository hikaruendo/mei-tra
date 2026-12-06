import { safeSupportContent } from './support-safety';
import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import type {
  SupportAdministration,
  SupportCapabilities,
  SupportConversationCursor,
  SupportConversationPage,
  SupportConversation,
  SupportSettings,
  SupportStatus,
  SupportSubmission,
} from '@contracts/support';
import type { AuthenticatedUser } from '../types/user.types';
import { SupportRepository } from './support.repository';
import { AnthropicSupportModel, OllamaSupportModel } from './support-model';
import { buildSupportInput, validReferences } from './support-knowledge';
import type { ClaimedMessage, GenerationResult } from '../types/support.types';
@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);
  private warningAt = 0;
  private warn() {
    if (Date.now() - this.warningAt > 300000) {
      this.warningAt = Date.now();
      this.logger.warn(
        'Support background operation unavailable; pending work will be checked again',
      );
    }
  }
  private processing = false;
  private maintaining = false;
  constructor(
    private readonly repository: SupportRepository,
    private readonly config: ConfigService,
    private readonly api: AnthropicSupportModel,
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
    return (
      this.config.get<string>('SUPPORT_LOCAL_APPROVED') === 'true' &&
      Boolean(this.config.get<string>('SUPPORT_PUBLIC_LOCAL_URL'))
    );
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
  private call<T>(
    action: string,
    user: AuthenticatedUser | null,
    data: Record<string, unknown> = {},
  ) {
    return this.repository.command<T>(
      action,
      user?.id ?? null,
      this.operator,
      data,
    );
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
    return this.call('capabilities', user);
  }
  list(user: AuthenticatedUser, cursor?: SupportConversationCursor) {
    return this.call<SupportConversationPage>('list', user, {
      cursor: cursor ?? null,
    });
  }
  get(id: string, user: AuthenticatedUser) {
    return this.call<SupportConversation>('get', user, { conversationId: id });
  }
  async submit(id: string, input: SupportSubmission, user: AuthenticatedUser) {
    if (!this.enabled) throw new NotFoundException('Support unavailable');
    const result = await this.call<SupportConversation>('submit', user, {
      ...input,
      conversationId: id,
      aiAvailable: this.modelConfigured && safeSupportContent(input.body),
      localAvailable: this.localConfigured && safeSupportContent(input.body),
      allowPublic: this.publicReady,
    });
    void this.process().catch(() => undefined);
    return result;
  }
  admin(user: AuthenticatedUser) {
    this.requireOperator(user);
    return this.call<SupportAdministration>('admin', user);
  }
  adminConversations(
    user: AuthenticatedUser,
    cursor?: SupportConversationCursor,
  ) {
    this.requireOperator(user);
    return this.call<SupportConversationPage>('admin_list', user, {
      cursor: cursor ?? null,
    });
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
    return this.call<SupportAdministration>('settings', user, { ...settings });
  }
  status(id: string, status: SupportStatus, user: AuthenticatedUser) {
    this.requireOperator(user);
    return this.call<SupportConversation>('status', user, {
      conversationId: id,
      status,
    });
  }
  @Interval(1000)
  async process(): Promise<void> {
    if (!this.enabled || this.processing) return;
    this.processing = true;
    try {
      const job = await this.call<ClaimedMessage | null>('claim', null, {
        reservationYen: this.reservation(),
        model: this.api.model,
        localModel:
          this.config.get<string>('SUPPORT_LOCAL_MODEL') || 'qwen3:8b',
        aiAvailable: this.modelConfigured,
        localAvailable: this.localConfigured,
        allowPublic: this.publicReady,
      });
      if (!job) return;
      const remaining = new Date(job.deadline).getTime() - Date.now();
      const dependencies = job.messages.map((m) => m.id);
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
        await this.call('complete', null, {
          attemptId: job.attemptId,
          messageId: job.messageId,
          state: 'answered',
          answer: result.answer,
          summary: result.summary,
          dependencies,
          expiresAt,
          actualYen,
        });
      } catch {
        // Unknown/invalid provider outcomes retain their reservation; never silently retry.
        await this.call('complete', null, {
          attemptId: job.attemptId,
          messageId: job.messageId,
          state: 'unavailable',
          dependencies,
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
    const url = this.config.get<string>('SUPPORT_PUBLIC_LOCAL_URL');
    if (!url || this.config.get<string>('SUPPORT_LOCAL_APPROVED') !== 'true')
      throw new Error('local_not_approved');
    return new OllamaSupportModel(
      url,
      this.config.get<string>('SUPPORT_LOCAL_MODEL') || 'qwen3:8b',
    );
  }
  @Interval(10000)
  async maintenance(): Promise<void> {
    if (!this.enabled || this.maintaining) return;
    this.maintaining = true;
    try {
      await this.call('cleanup', null);
    } catch {
      this.warn();
    } finally {
      this.maintaining = false;
    }
  }
}
