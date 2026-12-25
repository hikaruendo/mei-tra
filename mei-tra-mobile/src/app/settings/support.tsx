import { Redirect, useIsFocused, useRouter } from 'expo-router';

import { MenuFrame } from '@/components/menu/MenuScaffold';
import { SupportView } from '@/components/support/SupportView';
import { useAuth } from '@/context/AuthContext';
import { useSupportUpdates } from '@/hooks/useSupportUpdates';
import { t } from '@/i18n';

export default function SupportScreen() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { hasUpdates, refresh } = useSupportUpdates();
  // Fetching an open conversation marks it read, so it stops while another screen covers it.
  const focused = useIsFocused();
  if (!loading && !user) return <Redirect href="/sign-in" />;
  return (
    <MenuFrame hideBackWithKeyboard onBack={() => router.dismissTo('/home')} title={t('menu.items.chat')}>
      <SupportView active={focused} hasUpdates={hasUpdates} onUpdateSeen={refresh} />
    </MenuFrame>
  );
}
