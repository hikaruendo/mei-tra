import { useLocale } from '@/context/LocaleContext';
import { useRouter } from 'expo-router';
import { SettingsLinkRow } from '@/components/settings/SettingsScaffold';
import { useSupportAccess } from '@/hooks/useSupportAccess';
import { t } from '@/i18n';
export function SupportSettingsEntry() {
  useLocale();
  const available = useSupportAccess();
  const router = useRouter();
  return available ? (
    <SettingsLinkRow
      label={t('support.title')}
      onPress={() => router.push('/settings/support')}
    />
  ) : null;
}
