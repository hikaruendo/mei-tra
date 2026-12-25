import { t } from '@/i18n';
import type { MobileAuthUser } from '@/types/auth';

export function displayNameOf(user: Pick<MobileAuthUser, 'email' | 'profile'>): string {
  return (
    user.profile?.displayName ||
    user.profile?.username ||
    user.email?.split('@')[0] ||
    t('common.player')
  );
}
