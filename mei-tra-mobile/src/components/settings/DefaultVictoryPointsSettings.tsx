import { useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { defaultPointsToWin, parsePointsToWinInput } from '@meitra/game-client/room-preferences';
import { SettingsCard } from './SettingsScaffold';
import { Button } from '@/components/ui/Button';
import { Text, TextInput } from '@/components/ui/Text';
import { useAuth } from '@/context/AuthContext';
import { t } from '@/i18n';
import { updateProfile } from '@/lib/profile-api';
import { colors } from '@/theme/colors';

export function DefaultVictoryPointsSettings() {
  const { user, getAccessToken, refreshProfile } = useAuth();
  const [draft, setDraft] = useState<{ userId: string; value: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const saved = defaultPointsToWin(user?.profile?.defaultPointsToWin, user?.isAnonymous);
  const value = draft && draft.userId === user?.id ? draft.value : String(saved);
  if (!user || user.isAnonymous) return null;

  const save = async () => {
    if (pending.current) return;
    const points = parsePointsToWinInput(value);
    if (points === null) { setError(t('settings.invalidVictoryPoints')); return; }
    if (points === saved) return;
    pending.current = true;
    setSaving(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error(t('settings.authExpired'));
      const savedProfile = await updateProfile(user.id, token, { preferences: { defaultPointsToWin: points } });
      await refreshProfile(savedProfile);
      setDraft(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : t('settings.settingUpdateFailed'));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return (
    <SettingsCard title={t('settings.defaultVictoryPoints')} description={t('settings.defaultVictoryPointsHint')}>
      <TextInput
        accessibilityLabel={t('settings.defaultVictoryPoints')}
        editable={!saving}
        keyboardType="number-pad"
        value={value}
        onChangeText={(next) => { setDraft({ userId: user.id, value: next }); setError(null); }}
        onSubmitEditing={() => void save()}
        style={styles.input}
      />
      <Button disabled={parsePointsToWinInput(value) === saved} loading={saving} onPress={() => void save()}>{t('settings.save')}</Button>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </SettingsCard>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 12, color: colors.text, backgroundColor: colors.backgroundElevated, fontSize: 17 },
  error: { color: colors.dangerText, fontSize: 14 },
});
