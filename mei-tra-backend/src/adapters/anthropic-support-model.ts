import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { GenerationInput, GenerationResult } from '../types/support.types';
import type { ISupportModel } from '../services/interfaces/support-model.interface';
import {
  isModelObject,
  parseGeneration,
  SUPPORT_SCHEMA,
} from './support-model-output';

@Injectable()
export class AnthropicSupportModel implements ISupportModel {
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
      !isModelObject(counted) ||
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
      !isModelObject(value) ||
      !Array.isArray(value.content) ||
      !isModelObject(value.usage) ||
      value.stop_reason !== 'end_turn'
    )
      throw new Error('invalid_model_output');
    const text = value.content
      .filter(isModelObject)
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
