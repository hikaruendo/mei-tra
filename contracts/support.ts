export type SupportStatus = 'unreviewed' | 'planned' | 'done';
export type SupportLocale = 'ja' | 'en';
export type SupportAnswerState =
  | 'pending'
  | 'running'
  | 'answered'
  | 'unavailable'
  | 'limited';
export interface SupportContext {
  screen: string;
  mode?: 'normal' | 'pro';
  version?: string;
}
export interface SupportMessage {
  context: SupportContext;
  id: string;
  body: string;
  answer: string | null;
  summary: string | null;
  state: SupportAnswerState;
  createdAt: string;
  expiresAt: string;
}
export interface SupportConversation {
  preview?: string;
  owned?: boolean;
  id: string;
  locale: SupportLocale;
  status: SupportStatus;
  comparisonAllowed: boolean;
  createdAt: string;
  updatedAt: string;
  messages?: SupportMessage[];
}
export interface SupportCapabilities {
  available: boolean;
  operator: boolean;
}
export interface SupportConversationCursor {
  updatedAt: string;
  id: string;
}
export interface SupportConversationPage {
  conversations: SupportConversation[];
  nextCursor: SupportConversationCursor | null;
}
export interface SupportSubmission {
  requestId: string;
  body: string;
  locale: SupportLocale;
  context: SupportContext;
}
export interface SupportSettings {
  paused: boolean;
  provider: 'api' | 'local';
  rollout: 'operators' | 'pilot' | 'all';
  pilotIds: string[];
}
export interface SupportAdministration {
  settings: SupportSettings;
  estimatedYen: number;
  reservedYen: number;
}
export interface SupportEvaluation {
  fixtureKey?: string | null;
  id: string;
  parentId: string | null;
  kind: 'input' | 'result' | 'review';
  ready: boolean;
  expiresAt: string;
  createdAt: string;
}
export interface SupportEvaluationPreview {
  document: { input: { messages: { role: string; content: string }[] } };
  hash: string;
}
export interface SupportEvaluationFixture {
  id: string;
  locale: string;
  title: string;
  message: string;
  expectation: string;
}
