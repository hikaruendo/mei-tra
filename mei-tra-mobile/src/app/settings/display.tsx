import { useRouter } from 'expo-router';

import { MenuGate } from '@/components/menu/MenuGate';
import { FontSizeSettings } from '@/components/settings/FontSizeSettings';
import { LanguageSettings } from '@/components/settings/LanguageSettings';
import { SettingsScaffold } from '@/components/settings/SettingsScaffold';
import { ThemeSettings } from '@/components/settings/ThemeSettings';
import { t } from '@/i18n';

export default function DisplaySettingsScreen() {
  const router = useRouter();
  return (
    <MenuGate>
      {() => (
        <SettingsScaffold onBack={() => router.replace('/settings')} title={t('settings.displayAndLanguage')}>
          <ThemeSettings />
          <FontSizeSettings />
          <LanguageSettings />
        </SettingsScaffold>
      )}
    </MenuGate>
  );
}
