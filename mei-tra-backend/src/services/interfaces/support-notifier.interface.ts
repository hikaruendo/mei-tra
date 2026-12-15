import type { SupportNotification } from '../../types/support.types';

export interface ISupportNotifier {
  readonly configured: boolean;
  notify(notification: SupportNotification): Promise<void>;
}
