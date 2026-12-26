import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { SettingsCard } from './SettingsScaffold';
import { SettingToggle } from '@/components/menu/SettingToggle';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/context/AuthContext';
import { useBgmSetting } from '@/context/BgmContext';
import { t } from '@/i18n';
import { updateProfile } from '@/lib/profile-api';
import { themedStyles } from '@/theme/themed';

const TOGGLES = [
  { preference: 'sound', label: 'settings.soundEffects' },
  { preference: 'startPlayerAnimation', label: 'settings.jankenToggle' },
] as const;
type Preference = (typeof TOGGLES)[number]['preference'];

export function EffectSettings() {
  const styles = useStyles();
  const { user, getAccessToken, refreshProfile } = useAuth();
  const bgm = useBgmSetting();
  // Values being saved, shown until the refreshed profile has them.
  const [saving, setSaving] = useState<Partial<Record<Preference, boolean>>>({});
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;

  const save = async (preference: Preference, next: boolean) => {
    setError(null);
    setSaving((current) => ({ ...current, [preference]: next }));
    try {
      const token = await getAccessToken();
      if (!token) throw new Error(t('settings.authExpired'));
      await updateProfile(user.id, token, { preferences: { [preference]: next } });
      await refreshProfile();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('settings.settingUpdateFailed'));
    } finally {
      setSaving((current) => ({ ...current, [preference]: undefined }));
    }
  };

  return (
    <SettingsCard title={t('settings.effectsAndSound')}>
      <SettingToggle label={t('settings.bgm')} onValueChange={bgm.setEnabled} value={bgm.enabled} />
      {TOGGLES.map(({ preference, label }) => (
        <SettingToggle
          disabled={saving[preference] !== undefined}
          key={preference}
          label={t(label)}
          onValueChange={(value) => void save(preference, value)}
          value={saving[preference] ?? user.profile?.[preference] ?? true}
        />
      ))}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </SettingsCard>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  error: { color: colors.dangerText, fontSize: 14, lineHeight: 20 },
}));
