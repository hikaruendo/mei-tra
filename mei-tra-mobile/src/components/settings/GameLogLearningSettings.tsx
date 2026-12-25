import { Text } from '@/components/ui/Text';
import { useState } from 'react';
import { StyleSheet, Switch } from 'react-native';
import { SettingsCard } from './SettingsScaffold';
import { useAuth } from '@/context/AuthContext';
import { updateProfile } from '@/lib/profile-api';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

export function GameLogLearningSettings() {
  const styles = useStyles();
  const { user, getAccessToken, refreshProfile } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [override, setOverride] = useState<boolean | null>(null);
  const enabled = override ?? user?.profile?.gameLogLearningEnabled !== false;
  const save = async (next: boolean) => {
    if (!user || saving) return;
    setSaving(true);
    setError(null);
    setOverride(next);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error(t('settings.authExpired'));
      await updateProfile(user.id, token, {
        preferences: { gameLogLearningEnabled: next },
      });
      await refreshProfile();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : t('settings.settingUpdateFailed'),
      );
    } finally {
      setSaving(false);
      setOverride(null);
    }
  };
  return (
    <SettingsCard
      title={t('settings.gameLogLearning')}
      description={t('settings.gameLogLearningHint')}
    >
      <Switch
        value={enabled}
        onValueChange={(next) => void save(next)}
        disabled={saving}
        accessibilityLabel={t('settings.gameLogLearning')}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </SettingsCard>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({ error: { color: colors.dangerText } }));
