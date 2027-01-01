import { useRouter } from 'expo-router';

import { MenuGate } from '@/components/menu/MenuGate';
import { EffectSettings } from '@/components/settings/EffectSettings';
import { SettingsScaffold } from '@/components/settings/SettingsScaffold';
import { t } from '@/i18n';

export default function SoundSettingsScreen() {
  const router = useRouter();
  return (
    <MenuGate>
      {() => (
        <SettingsScaffold onBack={() => router.replace('/settings')} title={t('settings.effectsAndSound')}>
          <EffectSettings />
        </SettingsScaffold>
      )}
    </MenuGate>
  );
}
