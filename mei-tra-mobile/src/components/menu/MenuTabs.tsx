import { Pressable, StyleSheet, View } from 'react-native';

import { GradientFill } from './GradientFill';
import { Text } from '@/components/ui/Text';
import { palette } from '@/theme/palette';

interface MenuTabsProps<T extends string> {
  tabs: readonly { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
}

export function MenuTabs<T extends string>({ tabs, selected, onSelect }: MenuTabsProps<T>) {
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
            <GradientFill stops={active ? palette.menu.cta : palette.menu.plate} />
            <Text style={[styles.label, active && styles.activeLabel]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8 },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 2,
    borderColor: palette.menu.frameDim,
    borderRadius: 6,
    overflow: 'hidden',
  },
  active: { borderColor: palette.menu.ctaEdge },
  label: { color: palette.menu.title, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  activeLabel: { color: palette.menu.onCta },
});
