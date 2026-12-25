import { Redirect, useRouter } from 'expo-router';

import { MenuFrame } from '@/components/menu/MenuScaffold';
import { SupportView } from '@/components/support/SupportView';
import { useAuth } from '@/context/AuthContext';
import { useSupportUpdates } from '@/hooks/useSupportUpdates';
import { t } from '@/i18n';

export default function SupportScreen() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { hasUpdates, refresh } = useSupportUpdates();
  if (!loading && !user) return <Redirect href="/sign-in" />;
  return (
    <MenuFrame hideBackWithKeyboard onBack={() => router.dismissTo('/home')} title={t('menu.items.chat')}>
      <SupportView hasUpdates={hasUpdates} onUpdateSeen={refresh} />
    </MenuFrame>
  );
}
