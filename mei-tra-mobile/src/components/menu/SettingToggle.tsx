import { Pressable, StyleSheet, View } from 'react-native';

import { GradientFill } from './GradientFill';
import { PlannedBadge } from './PlannedNotice';
import { Text } from '@/components/ui/Text';
import { palette } from '@/theme/palette';

interface SettingToggleProps {
  label: string;
  value: boolean;
  disabled?: boolean;
  onValueChange: (value: boolean) => void;
}

/** A labelled ON / OFF pair. The whole row is one switch. */
export function SettingToggle({ label, value, disabled, onValueChange }: SettingToggleProps) {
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
            {side === value ? <GradientFill stops={palette.menu.cta} /> : null}
            <Text style={[styles.sideLabel, side === value && styles.selectedLabel]}>
              {side ? 'ON' : 'OFF'}
            </Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

/** Same row for a setting that does not exist yet. */
export function PlannedSetting({ label }: { label: string }) {
  return (
    <View accessible style={styles.row}>
      <Text style={[styles.label, styles.plannedLabel]}>{label}</Text>
      <PlannedBadge />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pressed: { opacity: 0.72 },
  label: { flex: 1, color: palette.text.primary, fontSize: 15, fontWeight: '700' },
  plannedLabel: { color: palette.menu.planned },
  pair: { flexDirection: 'row', gap: 4 },
  side: {
    minWidth: 54,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: palette.menu.frameDim,
    borderRadius: 6,
    backgroundColor: palette.menu.plate[1],
    overflow: 'hidden',
  },
  selected: { borderColor: palette.menu.ctaEdge },
  sideLabel: { color: palette.menu.planned, fontSize: 14, fontWeight: '800' },
  selectedLabel: { color: palette.menu.onCta },
});
