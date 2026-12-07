import type { GenerationResult } from '../types/support.types';
import { redactSupportText } from '../domain/support-content';

export function isModelObject(
  value: unknown,
): value is Record<string, unknown> {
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
    !isModelObject(value) ||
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
