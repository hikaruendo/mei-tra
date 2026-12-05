import { safeSupportContent } from './support-safety';
import * as fixtures from './evaluation-fixtures.json';
import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import type {
  SupportAdministration,
  SupportCapabilities,
  SupportConversationCursor,
  SupportConversationPage,
  SupportConversation,
  SupportEvaluation,
  SupportSettings,
  SupportStatus,
  SupportSubmission,
} from '@contracts/support';
import type { AuthenticatedUser } from '../types/user.types';
import { SupportRepository } from './support.repository';
import {
  SUPPORT_GENERATION_VERSION,
  OLLAMA_SUPPORT_OPTIONS,
  parseGeneration,
  AnthropicSupportModel,
  OllamaSupportModel,
  redactSupportText,
} from './support-model';
import {
  buildSupportInput,
  supportHash,
  validReferences,
} from './support-knowledge';
import type {
  ArtifactRow,
  ClaimedMessage,
  EvaluationDocument,
  GenerationResult,
} from '../types/support.types';
import { SupportStorage } from './support-storage';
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
  private inventoryAt = 0;
  constructor(
    private readonly repository: SupportRepository,
    private readonly config: ConfigService,
    private readonly api: AnthropicSupportModel,
    private readonly storage: SupportStorage,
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
  consent(id: string, allowed: boolean, user: AuthenticatedUser) {
    return this.call<SupportConversation>('consent', user, {
      conversationId: id,
      allowed,
    });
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
        const document = buildSupportInput(
          job.locale,
          job.messages,
          job.redactions,
        );
        const model = job.provider === 'api' ? this.api : this.localModel();
        const result = await model.generate(
          document.input,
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
  fixtures(user: AuthenticatedUser) {
    this.requireOperator(user);
    return fixtures;
  }
  async createFixture(key: string, user: AuthenticatedUser) {
    this.requireOperator(user);
    const fixture = fixtures.find((x) => x.id === key);
    if (!fixture) throw new BadRequestException('Unknown fixture');
    const row = await this.call<ArtifactRow>('artifact_prepare_fixture', user, {
      id: randomUUID(),
      fixtureKey: key,
    });
    const document = buildSupportInput(fixture.locale as 'ja' | 'en', [
      {
        id: randomUUID(),
        body: fixture.message,
        answer: null,
        expires_at: row.expires_at,
        context: { screen: 'help' },
      },
    ]);
    return this.saveArtifact(
      row,
      {
        ...document,
        fixture: { id: fixture.id, expectation: fixture.expectation },
      },
      user,
    );
  }
  async review(
    id: string,
    useful: boolean,
    majorError: boolean,
    user: AuthenticatedUser,
  ) {
    this.requireOperator(user);
    await this.artifact(id, user);
    const row = await this.call<ArtifactRow>('artifact_review', user, {
      id,
      resultId: randomUUID(),
    });
    return this.saveArtifact(
      row,
      {
        schemaVersion: 1,
        resultId: id,
        useful,
        majorError,
        reviewedAt: new Date().toISOString(),
      },
      user,
    );
  }
  private projection(a: ArtifactRow): SupportEvaluation {
    return {
      id: a.id,
      parentId: a.parent_id,
      fixtureKey: a.fixture_key ?? null,
      kind: a.kind,
      ready: a.ready,
      expiresAt: a.expires_at,
      createdAt: a.created_at,
    };
  }
  evaluations(user: AuthenticatedUser) {
    this.requireOperator(user);
    return this.call<SupportEvaluation[]>('artifact_list', user);
  }
  async createEvaluation(
    conversationId: string,
    user: AuthenticatedUser,
    approvedHash: string,
  ) {
    this.requireOperator(user);
    if (!this.storage.configured)
      throw new ServiceUnavailableException('Evaluation storage unavailable');
    const prepared = await this.call<{
      artifact: ArtifactRow;
      conversation: SupportConversation;
      messages: ClaimedMessage['messages'];
      redactions: string[];
    }>('artifact_prepare', user, { id: randomUUID(), conversationId });
    const messages = prepared.messages;
    const document = buildSupportInput(
      prepared.conversation.locale,
      messages,
      prepared.redactions,
    );
    if (supportHash(document) !== approvedHash)
      throw new BadRequestException('Preview changed; review again');
    return this.saveArtifact(prepared.artifact, document, user);
  }
  async previewEvaluation(conversationId: string, user: AuthenticatedUser) {
    this.requireOperator(user);
    const source = await this.call<{
      conversation: SupportConversation;
      messages: ClaimedMessage['messages'];
      redactions: string[];
    }>('artifact_preview', user, { conversationId });
    const document = buildSupportInput(
      source.conversation.locale,
      source.messages,
      source.redactions,
    );
    return { document, hash: supportHash(document) };
  }
  private async saveArtifact(
    row: ArtifactRow,
    value: unknown,
    user: AuthenticatedUser,
  ) {
    try {
      const hash = await this.storage.put(row.object_key, value);
      const ready = await this.call<ArtifactRow>('artifact_ready', user, {
        id: row.id,
        sha256: hash,
      });
      return this.projection(ready);
    } catch {
      // Do not leave a file behind when consent changed during PUT. Inventory catches crash windows.
      try {
        await this.storage.remove(row.object_key);
      } catch {
        /* pending row/deletion job remains retryable */
      }
      throw new ServiceUnavailableException('Evaluation could not be saved');
    }
  }
  async artifact(id: string, user: AuthenticatedUser): Promise<unknown> {
    this.requireOperator(user);
    const row = await this.call<ArtifactRow & { sha256: string }>(
      'artifact_get',
      user,
      { id },
    );
    const value = await this.storage.get(row.object_key);
    await this.call('artifact_get', user, { id });
    if (supportHash(value) !== row.sha256)
      throw new ServiceUnavailableException(
        'Evaluation integrity check failed',
      );
    return value;
  }
  async result(id: string, value: unknown, user: AuthenticatedUser) {
    this.requireOperator(user);
    const input = (await this.artifact(id, user)) as EvaluationDocument;
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new BadRequestException('Invalid result');
    const v = value as Record<string, unknown>;
    let generated: GenerationResult;
    try {
      generated = parseGeneration(
        JSON.stringify({
          answer: v.answer,
          summary: v.summary,
          references: v.references,
        }),
        v.inputTokens,
        v.outputTokens,
      );
    } catch {
      throw new BadRequestException('Invalid result');
    }
    if (
      input.generationVersion !== SUPPORT_GENERATION_VERSION ||
      !['cold', 'warm', 'unspecified'].includes(String(v.runKind)) ||
      v.inputHash !== supportHash(input) ||
      typeof v.model !== 'string' ||
      !/^[\w:.-]{1,100}$/.test(v.model) ||
      typeof v.digest !== 'string' ||
      !/^[a-f0-9]{64}$/i.test(v.digest) ||
      typeof v.answer !== 'string' ||
      v.answer.length > 6000 ||
      typeof v.elapsedMs !== 'number' ||
      !Number.isFinite(v.elapsedMs) ||
      v.elapsedMs < 0
    )
      throw new BadRequestException('Invalid result');
    const row = await this.call<ArtifactRow>('artifact_result', user, {
      id,
      resultId: randomUUID(),
    });
    return this.saveArtifact(
      row,
      {
        schemaVersion: 1,
        inputHash: v.inputHash,
        model: v.model,
        digest: v.digest,
        answer: redactSupportText(generated.answer),
        summary: generated.summary,
        references: generated.references,
        usage: { input: generated.inputTokens, output: generated.outputTokens },
        generationVersion: SUPPORT_GENERATION_VERSION,
        options: OLLAMA_SUPPORT_OPTIONS,
        runKind: v.runKind,
        elapsedMs: v.elapsedMs,
        review: { useful: null, majorError: null },
      },
      user,
    );
  }
  async compareApi(id: string, user: AuthenticatedUser) {
    this.requireOperator(user);
    if (!this.enabled || !this.modelConfigured)
      throw new ServiceUnavailableException('AI unavailable');
    const document = (await this.artifact(id, user)) as EvaluationDocument;
    if (
      document.generationVersion !== SUPPORT_GENERATION_VERSION ||
      !document.input?.messages?.length
    )
      throw new BadRequestException(
        'Comparison settings changed; create a new input',
      );
    const attemptId = await this.call<string>('evaluation_reserve', user, {
      reservationYen: this.reservation(),
      model: this.api.model,
    });
    const start = Date.now();
    const result = await this.api.generate(
      document.input,
      AbortSignal.timeout(20000),
    );
    await this.call('evaluation_complete', null, {
      attemptId,
      actualYen: this.actual(result),
    });
    if (
      !safeSupportContent(result.answer) ||
      !validReferences(result.references, document.input.locale)
    )
      throw new ServiceUnavailableException('Invalid references');
    const row = await this.call<ArtifactRow>('artifact_result', user, {
      id,
      resultId: randomUUID(),
    });
    return this.saveArtifact(
      row,
      {
        schemaVersion: 1,
        inputHash: supportHash(document),
        model: this.api.model,
        generationVersion: SUPPORT_GENERATION_VERSION,
        maxTokens: 1200,
        thinking: 'disabled',
        effort: 'low',
        answer: result.answer,
        summary: result.summary,
        elapsedMs: Date.now() - start,
        usage: { input: result.inputTokens, output: result.outputTokens },
        review: { useful: null, majorError: null },
      },
      user,
    );
  }
  @Interval(10000)
  async maintenance(): Promise<void> {
    if ((!this.enabled && !this.storage.configured) || this.maintaining) return;
    this.maintaining = true;
    try {
      await this.call('cleanup', null);
      if (!this.storage.configured) return;
      const keys = await this.call<string[]>('artifact_delete_jobs', null);
      for (const key of keys) {
        try {
          await this.storage.remove(key);
          await this.call('artifact_delete_done', null, { key });
        } catch {
          /* keep durable deletion request */
        }
      }
      if (Date.now() - this.inventoryAt > 600000) {
        this.inventoryAt = Date.now();
        for (const item of await this.storage.inventory())
          if (
            item.modified.getTime() < Date.now() - 600000 &&
            !(await this.call<boolean>('artifact_known', null, {
              key: item.key,
            }))
          )
            await this.storage.remove(item.key);
      }
    } catch {
      this.warn();
    } finally {
      this.maintaining = false;
    }
  }
}
