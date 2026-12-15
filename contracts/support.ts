export type SupportInboxView = 'open' | 'all';
export type SupportStatus = 'unreviewed' | 'planned' | 'done';
export type SupportLocale = 'ja' | 'en';
export const SUPPORT_AI_CONSENT_VERSION = 1;
export type SupportAnswerState =
  'pending' | 'running' | 'answered' | 'unavailable' | 'limited';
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
  /** Present only in an operator's authorized conversation detail. */
  authorUserId?: string;
  aiConsentVersion?: number | null;
  preview?: string;
  owned?: boolean;
  /** The owner has not opened it since it became planned or done. */
  hasUpdate?: boolean;
  id: string;
  locale: SupportLocale;
  status: SupportStatus;
  createdAt: string;
  updatedAt: string;
  messages?: SupportMessage[];
}
export interface SupportCapabilities {
  available: boolean;
  operator: boolean;
}
export interface SupportStatusUpdates {
  count: number;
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
  aiConsentVersion?: number;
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
