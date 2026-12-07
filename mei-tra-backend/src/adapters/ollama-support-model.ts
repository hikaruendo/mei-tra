import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { GenerationInput, GenerationResult } from '../types/support.types';
import type { ISupportModel } from '../services/interfaces/support-model.interface';
import {
  isModelObject,
  parseGeneration,
  SUPPORT_SCHEMA,
} from './support-model-output';

const OLLAMA_SUPPORT_OPTIONS = {
  temperature: 0,
  num_ctx: 16384,
  num_predict: 1200,
};

@Injectable()
export class OllamaSupportModel implements ISupportModel {
  readonly model: string;
  private readonly baseUrl: string;

  constructor(private readonly config: ConfigService) {
    this.baseUrl =
      config.get<string>('SUPPORT_PUBLIC_LOCAL_URL') ||
      'http://127.0.0.1:11434';
    this.model = config.get<string>('SUPPORT_LOCAL_MODEL') || 'qwen3:8b';
  }

  get configured(): boolean {
    return (
      this.config.get<string>('SUPPORT_LOCAL_APPROVED') === 'true' &&
      Boolean(this.config.get<string>('SUPPORT_PUBLIC_LOCAL_URL'))
    );
  }

  async generate(
    input: GenerationInput,
    signal: AbortSignal,
  ): Promise<GenerationResult> {
    if (!this.configured) throw new Error('local_not_approved');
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
      !isModelObject(value) ||
      !isModelObject(value.message) ||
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
