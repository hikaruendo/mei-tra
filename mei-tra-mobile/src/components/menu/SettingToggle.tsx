import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { themedStyles } from '@/theme/themed';

interface SettingToggleProps {
  label: string;
  value: boolean;
  disabled?: boolean;
  onValueChange: (value: boolean) => void;
}

/** A labelled ON / OFF pair. The whole row is one switch. */
export function SettingToggle({ label, value, disabled, onValueChange }: SettingToggleProps) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
      aria-checked={value}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.pair}>
        {([true, false] as const).map((side) => (
          <View key={String(side)} style={[styles.side, side === value && styles.selected]}>
            <Text style={[styles.sideLabel, side === value && styles.selectedLabel]}>
              {side ? 'ON' : 'OFF'}
            </Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pressed: { opacity: 0.72 },
  label: { flex: 1, color: palette.text.primary, fontSize: 15, fontWeight: '700' },
  pair: { flexDirection: 'row', gap: 4 },
  side: {
    minWidth: 54,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border.hairline,
    borderRadius: 8,
    backgroundColor: palette.surface.raised2,
  },
  selected: { borderColor: palette.accent.base, backgroundColor: palette.accent.base },
  sideLabel: { color: palette.text.secondary, fontSize: 14, fontWeight: '800' },
  selectedLabel: { color: palette.text.onAccent },
}));
