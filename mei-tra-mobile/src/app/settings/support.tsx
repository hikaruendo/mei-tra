import { Redirect, useRouter } from 'expo-router';
import { SettingsScaffold } from '@/components/settings/SettingsScaffold';
import { SupportView } from '@/components/support/SupportView';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/context/LocaleContext';
import { t } from '@/i18n';
export default function SupportScreen() {
  useLocale();
  const { user, loading } = useAuth();
  const router = useRouter();
  if (!loading && !user) return <Redirect href="/sign-in" />;
  return (
    <SettingsScaffold
      title={t('support.title')}
      onBack={() => router.replace('/settings/help')}
    >
      <SupportView />
    </SettingsScaffold>
  );
}
