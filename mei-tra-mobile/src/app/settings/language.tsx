import { Redirect, useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { SettingsCard, SettingsScaffold } from '@/components/settings/SettingsScaffold';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/context/LocaleContext';
import { t } from '@/i18n';
import { colors } from '@/theme/colors';

const LOCALE_OPTIONS = [
  { value: 'system' as const, labelKey: 'settings.languageSystem' },
  { value: 'ja' as const, labelKey: 'settings.languageJa' },
  { value: 'en' as const, labelKey: 'settings.languageEn' },
];

export default function LanguageSettingsScreen() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { preference, setPreference } = useLocale();

  if (!loading && !user) return <Redirect href="/sign-in" />;

  if (loading || !user) {
    return (
      <Screen contentStyle={styles.center}>
        <Text style={styles.loading}>{t('rooms.loadingAccount')}</Text>
      </Screen>
    );
  }

  return (
    <SettingsScaffold
      onBack={() => router.replace('/settings')}
      title={t('settings.language')}
    >
      <SettingsCard>
        {LOCALE_OPTIONS.map((option) => (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: preference === option.value }}
            aria-checked={preference === option.value}
            key={option.value}
            onPress={() => void setPreference(option.value)}
            style={({ pressed }) => [
              styles.option,
              preference === option.value && styles.active,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.label}>{t(option.labelKey)}</Text>
            {preference === option.value ? (
              <Text style={styles.check}>✓</Text>
            ) : null}
          </Pressable>
        ))}
      </SettingsCard>
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  loading: { color: colors.textMuted, fontSize: 16 },
  option: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundElevated,
  },
  active: { borderColor: colors.gold },
  label: { flex: 1, color: colors.text, fontSize: 16 },
  check: { color: colors.gold, fontSize: 18, fontWeight: '700' },
  pressed: { opacity: 0.7 },
});
