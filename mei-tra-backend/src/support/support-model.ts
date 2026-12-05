import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  GenerationAdapter,
  GenerationInput,
  GenerationResult,
} from '../types/support.types';
export const SUPPORT_GENERATION_VERSION = 'support-generation-v1';
export const OLLAMA_SUPPORT_OPTIONS = {
  temperature: 0,
  num_ctx: 16384,
  num_predict: 1200,
};
export const SUPPORT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['answer', 'summary', 'references'],
  properties: {
    answer: { type: 'string' },
    summary: { type: 'string' },
    references: { type: 'array', items: { type: 'string' } },
  },
};
export function redactSupportText(
  text: string,
  identifiers: string[] = [],
): string {
  for (const value of identifiers)
    if (value.length >= 2) text = text.split(value).join('[name]');
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi,
      '[id]',
    )
    .replace(/(?:\+\d{1,3}[- ]?)?0\d{1,4}[- ]\d{1,4}[- ]\d{3,4}/g, '[phone]');
}
function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
export function parseGeneration(
  text: string,
  inputTokens: unknown,
  outputTokens: unknown,
): GenerationResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('invalid_model_output');
  }
  if (
    !object(value) ||
    typeof value.answer !== 'string' ||
    !value.answer.trim() ||
    value.answer.length > 6000 ||
    typeof value.summary !== 'string' ||
    value.summary.length > 1200 ||
    !Array.isArray(value.references) ||
    value.references.length > 10 ||
    value.references.some(
      (x) => typeof x !== 'string' || !/^[a-zA-Z0-9_.-]{1,100}$/.test(x),
    ) ||
    !Number.isSafeInteger(inputTokens) ||
    !Number.isSafeInteger(outputTokens) ||
    Number(inputTokens) < 0 ||
    Number(outputTokens) < 0
  )
    throw new Error('invalid_model_output');
  return {
    answer: redactSupportText(value.answer),
    summary: redactSupportText(value.summary),
    references: value.references as string[],
    inputTokens: Number(inputTokens),
    outputTokens: Number(outputTokens),
  };
}
@Injectable()
export class AnthropicSupportModel implements GenerationAdapter {
  readonly model: string;
  constructor(private readonly config: ConfigService) {
    this.model = config.get<string>('SUPPORT_API_MODEL') || 'claude-haiku-5-5';
  }
  get configured(): boolean {
    return Boolean(this.config.get<string>('ANTHROPIC_API_KEY'));
  }
  async generate(
    input: GenerationInput,
    signal: AbortSignal,
  ): Promise<GenerationResult> {
    if (!this.configured) throw new Error('model_unavailable');
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'anthropic-version': '2026-10-21',
      Authorization: `Bearer ${this.config.get<string>('ANTHROPIC_API_KEY')}`,
    };
    const workspace = this.config.get<string>('ANTHROPIC_WORKSPACE_ID');
    if (workspace) headers['anthropic-workspace-id'] = workspace;
    const core = {
      model: this.model,
      system: input.system,
      messages: input.messages,
    };
    const count = await fetch(
      'https://api.anthropic.com/v1/messages/count_tokens',
      { method: 'POST', headers, body: JSON.stringify(core), signal },
    );
    if (!count.ok) throw new Error('model_unavailable');
    const counted: unknown = await count.json();
    if (
      !object(counted) ||
      !Number.isSafeInteger(counted.input_tokens) ||
      Number(counted.input_tokens) > 16000
    )
      throw new Error('input_limit');
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({
        ...core,
        max_tokens: 1200,
        stream: false,
        thinking: { type: 'disabled' },
        output_config: {
          effort: 'low',
          format: { type: 'json_schema', schema: SUPPORT_SCHEMA },
        },
      }),
    });
    if (!response.ok) throw new Error('model_unavailable');
    const value: unknown = await response.json();
    if (
      !object(value) ||
      !Array.isArray(value.content) ||
      !object(value.usage) ||
      value.stop_reason !== 'end_turn'
    )
      throw new Error('invalid_model_output');
    const text = value.content
      .filter(object)
      .filter((x) => x.type === 'text' && typeof x.text === 'string')
      .map((x) => x.text)
      .join('');
    return parseGeneration(
      text,
      value.usage.input_tokens,
      value.usage.output_tokens,
    );
  }
}
export class OllamaSupportModel implements GenerationAdapter {
  constructor(
    private readonly baseUrl = 'http://127.0.0.1:11434',
    readonly model = 'qwen3:8b',
  ) {}
  async digest(signal: AbortSignal): Promise<string> {
    const response = await fetch(`${this.baseUrl}/api/tags`, { signal });
    if (!response.ok) throw new Error('local_unavailable');
    const value: unknown = await response.json();
    if (!object(value) || !Array.isArray(value.models))
      throw new Error('local_unavailable');
    const entry = value.models
      .filter(object)
      .find((x) => x.name === this.model);
    if (!entry || typeof entry.digest !== 'string')
      throw new Error('local_model_missing');
    return entry.digest;
  }
  async generate(
    input: GenerationInput,
    signal: AbortSignal,
  ): Promise<GenerationResult> {
    const response = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal,
      body: JSON.stringify({
        model: this.model,
        stream: false,
        think: false,
        messages: [
          { role: 'system', content: input.system },
          ...input.messages,
        ],
        format: SUPPORT_SCHEMA,
        options: OLLAMA_SUPPORT_OPTIONS,
      }),
    });
    if (!response.ok) throw new Error('local_unavailable');
    const value: unknown = await response.json();
    if (
      !object(value) ||
      !object(value.message) ||
      typeof value.message.content !== 'string' ||
      value.done_reason === 'length'
    )
      throw new Error('invalid_model_output');
    return parseGeneration(
      value.message.content,
      value.prompt_eval_count,
      value.eval_count,
    );
  }
}
