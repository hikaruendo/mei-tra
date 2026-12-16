import type {
  SupportAdministration,
  SupportCapabilities,
  SupportConversation,
  SupportConversationCursor,
  SupportConversationPage,
  SupportInboxView,
  SupportSettings,
  SupportStatus,
  SupportStatusUpdates,
} from '@contracts/support';
import type {
  ClaimedMessage,
  SupportActor,
  SupportClaimOptions,
  SupportCompletion,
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
  getStatusUpdates(actor: SupportActor): Promise<SupportStatusUpdates>;
  /** Clears the owner's update mark; does nothing for anyone else. */
  markStatusSeen(actor: SupportActor, conversationId: string): Promise<void>;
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
}
