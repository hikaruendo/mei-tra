import type { SupportNotification } from '../../types/support.types';

export interface ISupportNotifier {
  notify(notification: SupportNotification): Promise<void>;
}
