import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View, type ViewProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { GradientFill } from './GradientFill';
import { Text } from '@/components/ui/Text';
import { useTextScale } from '@/context/FontSizeContext';
import { t } from '@/i18n';
import { palette } from '@/theme/palette';

interface MenuItem {
  key: 'collection' | 'ranking' | 'friends' | 'records' | 'rules' | 'options' | 'shop';
  href: Href;
  /** 24 × 24 filled outline. */
  icon: string;
  planned?: boolean;
}

const ITEMS: MenuItem[] = [
  {
    key: 'collection',
    href: '/collection',
    icon: 'M2 4 H22 V20 H2 Z M5 7 V17 H19 V7 Z M7 15 L11 10 L14 13 L16 11 L18 15 Z',
    planned: true,
  },
  {
    key: 'ranking',
    href: '/leaderboard',
    icon: 'M9 5 H15 V21 H9 Z M2 11 H8 V21 H2 Z M16 14 H22 V21 H16 Z M12 0 L13 2 L15 2.3 L13.6 3.7 L14 4.5 H10 L10.4 3.7 L9 2.3 L11 2 Z',
  },
  {
    key: 'friends',
    href: '/friends',
    icon: 'M8 4 A4 4 0 1 1 8 12 A4 4 0 1 1 8 4 Z M1 21 C1 16 4 13.5 8 13.5 C12 13.5 15 16 15 21 Z M16.5 6 A3.2 3.2 0 1 1 16.5 12.4 A3.2 3.2 0 1 1 16.5 6 Z M16.5 21 C16.5 18 15.8 15.8 14.5 14.2 C19 12.8 23 15.5 23 21 Z',
  },
  {
    key: 'records',
    href: '/records',
    icon: 'M4 2 H20 V22 H4 Z M7 6 V8 H17 V6 Z M7 10.5 V12.5 H17 V10.5 Z M7 15 V17 H13 V15 Z',
  },
  {
    key: 'rules',
    href: '/rules',
    icon: 'M2 3 H7 V8 H2 Z M10 4.5 H22 V6.5 H10 Z M2 10 H7 V15 H2 Z M10 11.5 H22 V13.5 H10 Z M2 17 H7 V22 H2 Z M10 18.5 H22 V20.5 H10 Z',
  },
  {
    key: 'options',
    href: '/settings',
    icon: 'M10.2 1 H13.8 L14.4 4 L16.6 5 L19.2 3.3 L21.7 5.8 L20 8.4 L20.9 10.6 L23 11 V14 L20.9 14.4 L20 16.6 L21.7 19.2 L19.2 21.7 L16.6 20 L14.4 21 L13.8 23 H10.2 L9.6 21 L7.4 20 L4.8 21.7 L2.3 19.2 L4 16.6 L3.1 14.4 L1 14 V11 L3.1 10.6 L4 8.4 L2.3 5.8 L4.8 3.3 L7.4 5 L9.6 4 Z M12 8 A4.5 4.5 0 1 0 12 17 A4.5 4.5 0 1 0 12 8 Z',
  },
  {
    key: 'shop',
    href: '/shop',
    icon: 'M3 3 H21 L23 9 A2.8 2.8 0 0 1 17.5 9.6 A2.8 2.8 0 0 1 12 9.6 A2.8 2.8 0 0 1 6.5 9.6 A2.8 2.8 0 0 1 1 9 Z M3 13.5 H21 V21 H3 Z M6 15.5 V18.5 H12 V15.5 Z',
    planned: true,
  },
];

// Seven labels fit one row from this width at the standard text size.
const ONE_ROW_WIDTH = 350;

/** Entrances to every screen outside a match, along the bottom of the home. */
export function MenuBar({ onLayout }: Pick<ViewProps, 'onLayout'>) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const oneRow = width >= ONE_ROW_WIDTH * useTextScale();

  return (
    <View onLayout={onLayout} style={styles.bar}>
      <GradientFill stops={palette.menu.plate} />
      <View style={styles.items}>
        {ITEMS.map(({ key, href, icon, planned }) => {
          const label = t(`menu.items.${key}`);
          const color = planned ? palette.menu.planned : palette.menu.onTile;
          return (
            <Pressable
              accessibilityLabel={planned ? t('menu.plannedItem', { name: label }) : label}
              accessibilityRole="button"
              key={key}
              onPress={() => router.push(href)}
              style={({ pressed }) => [
                styles.item,
                oneRow ? styles.inRow : styles.inGrid,
                pressed && styles.pressed,
              ]}
            >
              <Svg height={26} viewBox="0 0 24 24" width={26}>
                <Path
                  d={icon}
                  fill={planned ? palette.menu.planned : palette.menu.ornament}
                  fillRule="evenodd"
                />
              </Svg>
              <Text style={[styles.label, { color }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: 2,
    borderTopColor: palette.menu.frame,
    overflow: 'hidden',
  },
  items: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  item: { minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 4 },
  inRow: { flexGrow: 1, minWidth: 44 },
  inGrid: { width: '25%' },
  pressed: { opacity: 0.6 },
  label: { fontSize: 10, fontWeight: '700', textAlign: 'center' },
});
