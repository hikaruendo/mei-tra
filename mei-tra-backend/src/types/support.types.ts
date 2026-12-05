import type { SupportLocale } from '@contracts/support';
export interface ModelMessage {
  role: 'user' | 'assistant';
  content: string;
}
export interface GenerationInput {
  locale: SupportLocale;
  system: string;
  messages: ModelMessage[];
}
export interface GenerationResult {
  answer: string;
  summary: string;
  references: string[];
  inputTokens: number;
  outputTokens: number;
}
export interface GenerationAdapter {
  generate(
    input: GenerationInput,
    signal: AbortSignal,
  ): Promise<GenerationResult>;
}
export interface ClaimedMessage {
  redactions?: string[];
  attemptId: string;
  messageId: string;
  conversationId: string;
  locale: SupportLocale;
  provider: 'api' | 'local';
  deadline: string;
  messages: {
    id: string;
    body: string;
    answer: string | null;
    expires_at: string;
    context: Record<string, string>;
  }[];
}
export interface ArtifactRow {
  fixture_key?: string | null;
  id: string;
  parent_id: string | null;
  kind: 'input' | 'result' | 'review';
  object_key: string;
  ready: boolean;
  expires_at: string;
  created_at: string;
}
export interface EvaluationDocument {
  schemaVersion: 1;
  generationVersion: string;
  input: GenerationInput;
  knowledgeHash: string;
  promptVersion: string;
}
