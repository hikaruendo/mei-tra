import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ICONS } from './icons';
import { ClothBand } from './Motifs';
import { UpdateDot } from '@/components/support/UpdateDot';
import { Text } from '@/components/ui/Text';
import { useTextScale } from '@/context/FontSizeContext';
import { useSupportUpdates } from '@/hooks/useSupportUpdates';
import { t } from '@/i18n';
import { themedStyles, useTheme } from '@/theme/themed';

const ITEMS = [
  { key: 'ranking', href: '/leaderboard', icon: ICONS.trophy },
  { key: 'records', href: '/records', icon: ICONS.records },
  { key: 'rules', href: '/rules', icon: ICONS.rules },
  { key: 'chat', href: '/settings/support', icon: ICONS.chat },
  { key: 'options', href: '/settings', icon: ICONS.options },
] as const;

const MAX_WIDTH = 480;
const SIDE_PADDING = 4;
/** The longest label, 「ランキング」, in letters. */
const LONGEST_LABEL = 5;

/** Entrances to every screen outside a match, as a row of icons along the bottom of the home. */
export function MenuBar() {
  const { palette } = useTheme();
  const styles = useStyles();
  const router = useRouter();
  const { available, known, hasUpdates } = useSupportUpdates();
  // Hidden only once the server says the chat is off; a failed check must not take the entrance away.
  const items = ITEMS.filter(({ key }) => key !== 'chat' || available || !known);

  const { width } = useWindowDimensions();
  const scale = useTextScale();
  // Text multiplies this by the player's text size; the labels grow only while the longest still fits.
  const itemWidth = (Math.min(width, MAX_WIDTH) - SIDE_PADDING * 2) / items.length;
  const labelSize = Math.min(12, itemWidth / (LONGEST_LABEL + 0.6) / scale);

  return (
    <View style={styles.bar} testID="menu-bar">
      <View style={styles.below} />
      <ClothBand />
      <View style={styles.items}>
        {items.map(({ key, href, icon }) => (
          <Pressable
            accessibilityLabel={hasUpdates && key === 'chat'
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
              {hasUpdates && key === 'chat' ? <UpdateDot style={styles.dot} /> : null}
            </View>
            <Text adjustsFontSizeToFit minimumFontScale={0.7} numberOfLines={1} style={[styles.label, { fontSize: labelSize }]}>{t(`menu.items.${key}`)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  bar: { backgroundColor: palette.surface.raised },
  // Carries the bar's colour on under the phone's home indicator.
  below: { position: 'absolute', top: '100%', right: 0, left: 0, height: 80, backgroundColor: palette.surface.raised },
  items: {
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    paddingHorizontal: SIDE_PADDING,
    paddingTop: 12,
    paddingBottom: 8,
  },
  item: { flex: 1, minWidth: 0, minHeight: 56, alignItems: 'center', gap: 4 },
  dot: { position: 'absolute', top: -2, right: -4 },
  pressed: { opacity: 0.6 },
  label: { color: palette.text.primary, fontWeight: '700', textAlign: 'center' },
}));
