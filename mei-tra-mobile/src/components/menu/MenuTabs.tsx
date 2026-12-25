import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { themedStyles } from '@/theme/themed';

interface MenuTabsProps<T extends string> {
  tabs: readonly { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
}

/** The selected tab is filled with brass, like the chosen bid in BlowControls. */
export function MenuTabs<T extends string>({ tabs, selected, onSelect }: MenuTabsProps<T>) {
  const styles = useStyles();
  return (
    <View accessibilityRole="tablist" style={styles.tabs}>
      {tabs.map(({ value, label }) => {
        const active = value === selected;
        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            aria-selected={active}
            key={value}
            onPress={() => onSelect(value)}
            style={[styles.tab, active && styles.active]}
          >
            <Text style={[styles.label, active && styles.activeLabel]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8 },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    borderRadius: 8,
    backgroundColor: palette.surface.raised2,
  },
  active: { borderColor: palette.accent.base, backgroundColor: palette.accent.base },
  label: { color: palette.text.primary, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  activeLabel: { color: palette.text.onAccent },
}));
