import type { SupportLocale, SupportSubmission } from '@contracts/support';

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

export interface SupportActor {
  userId: string;
  operatorId: string | null;
}

export interface SupportGenerationAvailability {
  aiAvailable: boolean;
  localAvailable: boolean;
  allowPublic: boolean;
}

export interface SupportStoredSubmission
  extends SupportSubmission,
    SupportGenerationAvailability {
  conversationId: string;
}

export interface SupportClaimOptions extends SupportGenerationAvailability {
  reservationYen: number;
  model: string;
  localModel: string;
}

export type SupportCompletion = {
  attemptId: string;
  messageId: string;
  expiresAt: string;
} & (
  | { state: 'answered'; answer: string; summary: string; actualYen: number }
  | { state: 'unavailable' }
);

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

export interface SupportNotification {
  conversationId: string;
  seq: number;
  previousSeq: number | null;
  newMessages: number;
}
