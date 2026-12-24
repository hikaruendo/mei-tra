import { Redirect, useRouter } from 'expo-router';

import { SupportView } from '@/components/support/SupportView';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/context/AuthContext';
import { useSupportUpdates } from '@/hooks/useSupportUpdates';

export default function SupportScreen() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { hasUpdates, refresh } = useSupportUpdates();
  if (!loading && !user) return <Redirect href="/sign-in" />;
  return (
    <Screen>
      <SupportView
        hasUpdates={hasUpdates}
        onClose={() => router.dismissTo('/settings')}
        onUpdateSeen={refresh}
      />
    </Screen>
  );
}
