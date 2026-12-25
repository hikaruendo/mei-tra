import { FONT_SIZE_PRESET_ORDER, type DisplayFontSizePreset } from '@meitra/game-client/font-size';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { SettingsCard } from './SettingsScaffold';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/context/AuthContext';
import { useFontSizePreset } from '@/context/FontSizeContext';
import { t } from '@/i18n';
import { updateProfile } from '@/lib/profile-api';
import { themedStyles } from '@/theme/themed';

export function FontSizeSettings() {
  const styles = useStyles();
  const { user, getAccessToken, refreshProfile } = useAuth();
  const selected = useFontSizePreset();
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (fontSize: DisplayFontSizePreset) => {
    if (!user || pending.current || fontSize === selected) return;
    pending.current = true;
    setSaving(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error(t('settings.authExpired'));
      await updateProfile(user.id, token, { preferences: { fontSize } });
      await refreshProfile();
    } catch (error) {
      setError(error instanceof Error ? error.message : t('settings.settingUpdateFailed'));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return (
    <SettingsCard title={t('settings.fontSize')} description={t('settings.fontSizeHint')}>
      {FONT_SIZE_PRESET_ORDER.map((preset) => (
        <Pressable
          key={preset}
          accessibilityRole="radio"
          aria-checked={selected === preset}
          accessibilityLabel={t(`settings.fontSize_${preset}`)}
          accessibilityState={{ checked: selected === preset, disabled: saving }}
          disabled={saving}
          onPress={() => void save(preset)}
          style={[styles.option, selected === preset && styles.selected]}
        >
          <Text style={styles.label}>{selected === preset ? '✓ ' : ''}{t(`settings.fontSize_${preset}`)}</Text>
        </Pressable>
      ))}
      {saving ? <Text style={styles.label} accessibilityLiveRegion="polite">{t('settings.saving')}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </SettingsCard>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  option: { minHeight: 52, justifyContent: 'center', padding: 14, borderRadius: 12, borderWidth: 2, borderColor: colors.border },
  selected: { borderColor: colors.gold },
  label: { color: colors.text, fontSize: 16, fontWeight: '600' },
  error: { color: colors.dangerText, fontSize: 14 },
}));
