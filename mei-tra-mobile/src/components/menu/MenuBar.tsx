import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ICONS } from './icons';
import { ClothBand } from './Motifs';
import { UpdateDot } from '@/components/support/UpdateDot';
import { Text } from '@/components/ui/Text';
import { useSupportUpdates } from '@/hooks/useSupportUpdates';
import { t } from '@/i18n';
import { palette } from '@/theme/palette';

const ITEMS = [
  { key: 'ranking', href: '/leaderboard', icon: ICONS.trophy },
  { key: 'records', href: '/records', icon: ICONS.records },
  { key: 'rules', href: '/rules', icon: ICONS.rules },
  { key: 'options', href: '/settings', icon: ICONS.options },
] as const;

/** Entrances to every screen outside a match, as a row of icons along the bottom of the home. */
export function MenuBar() {
  const router = useRouter();
  // The contact chat lives in the options.
  const { hasUpdates } = useSupportUpdates();

  return (
    <View style={styles.bar} testID="menu-bar">
      <ClothBand />
      <View style={styles.items}>
        {ITEMS.map(({ key, href, icon }) => (
          <Pressable
            accessibilityLabel={hasUpdates && key === 'options'
              ? `${t(`menu.items.${key}`)}: ${t('support.statusUpdated')}`
              : t(`menu.items.${key}`)}
            accessibilityRole="button"
            key={key}
            onPress={() => router.push(href)}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            <View>
              <Svg height={34} viewBox="0 0 256 256" width={34}>
                <Path d={icon} fill={palette.accent.strong} />
              </Svg>
              {hasUpdates && key === 'options' ? <UpdateDot style={styles.dot} /> : null}
            </View>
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
  dot: { position: 'absolute', top: -2, right: -4 },
  pressed: { opacity: 0.6 },
  label: { color: palette.text.primary, fontSize: 12, fontWeight: '700', textAlign: 'center' },
});
