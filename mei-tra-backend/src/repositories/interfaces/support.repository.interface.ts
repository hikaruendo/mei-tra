import type {
  SupportAdministration,
  SupportCapabilities,
  SupportConversation,
  SupportConversationCursor,
  SupportConversationPage,
  SupportInboxView,
  SupportSettings,
  SupportStatus,
} from '@contracts/support';
import type {
  ClaimedMessage,
  SupportActor,
  SupportClaimOptions,
  SupportCompletion,
  SupportNotification,
  SupportStoredSubmission,
} from '../../types/support.types';

/** The database owns authorization, consent, retention, idempotency and budgets. */
export interface ISupportRepository {
  getCapabilities(actor: SupportActor): Promise<SupportCapabilities>;
  listConversations(
    actor: SupportActor,
    cursor?: SupportConversationCursor,
  ): Promise<SupportConversationPage>;
  getConversation(
    actor: SupportActor,
    conversationId: string,
  ): Promise<SupportConversation>;
  submitMessage(
    actor: SupportActor,
    input: SupportStoredSubmission,
  ): Promise<SupportConversation>;
  getAdministration(actor: SupportActor): Promise<SupportAdministration>;
  listOperatorConversations(
    actor: SupportActor,
    cursor?: SupportConversationCursor,
    view?: SupportInboxView,
  ): Promise<SupportConversationPage>;
  updateSettings(
    actor: SupportActor,
    settings: SupportSettings,
  ): Promise<SupportAdministration>;
  updateStatus(
    actor: SupportActor,
    conversationId: string,
    status: SupportStatus,
  ): Promise<SupportConversation>;
  claimMessage(
    operatorId: string | null,
    input: SupportClaimOptions,
  ): Promise<ClaimedMessage | null>;
  completeMessage(
    operatorId: string | null,
    input: SupportCompletion,
  ): Promise<void>;
  cleanup(operatorId: string | null): Promise<void>;
  /** Marks conversations idle for idleMinutes as notified and returns them. */
  claimNotifications(
    idleMinutes: number,
    limit: number,
  ): Promise<SupportNotification[]>;
  /** Undoes a claim whose email was not sent. */
  releaseNotification(notification: SupportNotification): Promise<void>;
}
