export interface ISupportNotifier {
  readonly configured: boolean;
  conversationStarted(conversationId: string): Promise<void>;
}
