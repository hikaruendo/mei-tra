import { Pressable, StyleSheet, View } from 'react-native';

import { SettingsCard } from './SettingsScaffold';
import { Text } from '@/components/ui/Text';
import { useSetTheme } from '@/context/AppearanceContext';
import { t } from '@/i18n';
import { THEME_NAMES, themedStyles, useTheme } from '@/theme/themed';

export function ThemeSettings() {
  const styles = useStyles();
  const { name: selected } = useTheme();
  const setTheme = useSetTheme();

  return (
    <SettingsCard title={t('settings.theme')}>
      <View accessibilityLabel={t('settings.theme')} accessibilityRole="radiogroup" style={styles.row}>
        {THEME_NAMES.map((name) => {
          const checked = name === selected;
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              aria-checked={checked}
              key={name}
              onPress={() => setTheme(name)}
              style={({ pressed }) => [styles.option, checked && styles.selected, pressed && styles.pressed]}
              testID={`theme-${name}`}
            >
              <Text style={[styles.label, checked && styles.selectedLabel]}>{t(`settings.theme_${name}`)}</Text>
            </Pressable>
          );
        })}
      </View>
    </SettingsCard>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  option: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    borderRadius: 8,
    backgroundColor: palette.surface.raised2,
  },
  selected: { borderColor: palette.accent.base, backgroundColor: palette.accent.base },
  pressed: { opacity: 0.72 },
  label: { color: palette.text.primary, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  selectedLabel: { color: palette.text.onAccent },
}));
