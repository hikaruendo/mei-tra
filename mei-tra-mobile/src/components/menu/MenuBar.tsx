import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View, type ViewProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ICONS } from './icons';
import { ClothBand } from './Motifs';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { palette } from '@/theme/palette';

const ITEMS = [
  { key: 'ranking', href: '/leaderboard', icon: ICONS.trophy },
  { key: 'records', href: '/records', icon: ICONS.records },
  { key: 'rules', href: '/rules', icon: ICONS.rules },
  { key: 'options', href: '/settings', icon: ICONS.options },
] as const;

/** Entrances to every screen outside a match, as a row of icons along the bottom of the home. */
export function MenuBar({ onLayout }: Pick<ViewProps, 'onLayout'>) {
  const router = useRouter();

  return (
    <View onLayout={onLayout} style={styles.bar} testID="menu-bar">
      <ClothBand />
      <View style={styles.items}>
        {ITEMS.map(({ key, href, icon }) => (
          <Pressable
            accessibilityLabel={t(`menu.items.${key}`)}
            accessibilityRole="button"
            key={key}
            onPress={() => router.push(href)}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            <Svg height={34} viewBox="0 0 256 256" width={34}>
              <Path d={icon} fill={palette.accent.strong} />
            </Svg>
            <Text style={styles.label}>{t(`menu.items.${key}`)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: palette.surface.raised },
  items: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    flexDirection: 'row',
    paddingHorizontal: 8,
    paddingTop: 12,
    paddingBottom: 8,
  },
  item: { flex: 1, minWidth: 0, minHeight: 56, alignItems: 'center', gap: 4 },
  pressed: { opacity: 0.6 },
  label: { color: palette.text.primary, fontSize: 12, fontWeight: '700', textAlign: 'center' },
});
