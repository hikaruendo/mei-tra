import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, View, type ViewProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ClothBand } from './Motifs';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { palette } from '@/theme/palette';

interface MenuItem {
  key: 'ranking' | 'records' | 'rules' | 'options';
  href: Href;
  /** 24 × 24 filled outline. */
  icon: string;
}

const ITEMS: MenuItem[] = [
  {
    key: 'ranking',
    href: '/leaderboard',
    icon: 'M9 5 H15 V21 H9 Z M2 11 H8 V21 H2 Z M16 14 H22 V21 H16 Z M12 0 L13 2 L15 2.3 L13.6 3.7 L14 4.5 H10 L10.4 3.7 L9 2.3 L11 2 Z',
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
];

// Four cards held as a hand: each leans away from the middle and sits a little lower.
const LEAN = [-7, -2.5, 2.5, 7];
const DROP = [5, 0, 0, 5];

/** Entrances to every screen outside a match, held along the bottom of the home. */
export function MenuBar({ onLayout }: Pick<ViewProps, 'onLayout'>) {
  const router = useRouter();

  return (
    <View onLayout={onLayout} style={styles.bar} testID="menu-bar">
      <ClothBand />
      <View style={styles.items}>
        {ITEMS.map(({ key, href, icon }, index) => (
          <Pressable
            accessibilityLabel={t(`menu.items.${key}`)}
            accessibilityRole="button"
            key={key}
            onPress={() => router.push(href)}
            style={styles.item}
          >
            {({ pressed }) => (
              <>
                <View
                  style={[
                    styles.card,
                    {
                      transform: [
                        { translateY: pressed ? DROP[index] - 6 : DROP[index] },
                        { rotate: `${LEAN[index]}deg` },
                      ],
                    },
                  ]}
                >
                  <Svg height={28} viewBox="0 0 24 24" width={28}>
                    <Path
                      d={icon}
                      fill={index % 2 ? palette.card.red : palette.card.ink}
                      fillRule="evenodd"
                    />
                  </Svg>
                </View>
                <Text style={styles.label}>{t(`menu.items.${key}`)}</Text>
              </>
            )}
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
  item: { flex: 1, minWidth: 0, alignItems: 'center', gap: 10 },
  card: {
    width: 44,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    backgroundColor: palette.card.face,
    boxShadow: '0 2px 5px rgba(0, 0, 0, 0.35)',
  },
  label: { color: palette.text.primary, fontSize: 12, fontWeight: '700', textAlign: 'center' },
});
