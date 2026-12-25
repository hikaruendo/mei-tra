import { Pressable, StyleSheet } from 'react-native';

import { SettingsCard } from '@/components/settings/SettingsScaffold';
import { Text } from '@/components/ui/Text';
import { useLocale } from '@/context/LocaleContext';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

const LOCALE_OPTIONS = [
  { value: 'system' as const, labelKey: 'settings.languageSystem' },
  { value: 'ja' as const, labelKey: 'settings.languageJa' },
  { value: 'en' as const, labelKey: 'settings.languageEn' },
];

export function LanguageSettings() {
  const styles = useStyles();
  const { preference, setPreference } = useLocale();

  return (
    <SettingsCard title={t('settings.language')}>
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
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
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
  check: { color: colors.goldText, fontSize: 18, fontWeight: '700' },
  pressed: { opacity: 0.7 },
}));
