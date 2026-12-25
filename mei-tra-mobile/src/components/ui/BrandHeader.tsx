import { Text } from '@/components/ui/Text';
import { Image, StyleSheet, View } from 'react-native';

import { themedStyles, useTheme } from '@/theme/themed';
import { getLocale, t } from '@/i18n';

// The lettering: "明専トランプ" in two lines, or "Meitra" alone.
const logos = {
  ja: { dark: require('../../../assets/images/meitra-hero-dark.png'), light: require('../../../assets/images/meitra-hero-light.png'), ratio: 760 / 524, headerHeight: 76 },
  en: { dark: require('../../../assets/images/meitra-hero-en-dark.png'), light: require('../../../assets/images/meitra-hero-en-light.png'), ratio: 532 / 195, headerHeight: 52 },
};

// The framed ace to the left of the lettering.
const card = require('../../../assets/images/meitra-card.png');
const CARD_RATIO = 352 / 456;
const CARD_HEIGHT = 76;

interface BrandHeaderProps {
  size?: 'header' | 'hero';
  subtitle?: string;
}

export function BrandHeader({ subtitle, size = 'header' }: BrandHeaderProps) {
  const styles = useStyles();
  const hero = size === 'hero';
  const { name } = useTheme();
  const { headerHeight, ratio, ...lettering } = logos[getLocale()];
  // The home's logo sits on the cushion, which is dark in both themes.
  const source = lettering[hero ? 'dark' : name];
  // Widths at the header's size; the home's logo keeps their proportion.
  const cardWidth = CARD_HEIGHT * CARD_RATIO;
  const letteringWidth = headerHeight * ratio;
  return (
    <View style={[styles.container, hero && styles.heroContainer]}>
      <View style={[styles.logoRow, hero && styles.heroRow]}>
        <View style={hero ? { flex: cardWidth } : { width: cardWidth }}>
          <Image
            source={card}
            style={[styles.picture, { aspectRatio: CARD_RATIO }]}
            resizeMode="contain"
            accessible={false}
          />
        </View>
        <View style={hero ? { flex: letteringWidth } : { width: letteringWidth }}>
          <Image
            source={source}
            style={[styles.picture, { aspectRatio: ratio }]}
            resizeMode="contain"
            accessible
            accessibilityLabel={t('common.logo')}
          />
        </View>
      </View>
      {subtitle ? (
        <Text numberOfLines={2} style={styles.subtitle}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  container: {
    gap: 4,
    flexShrink: 1,
    minWidth: 0,
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroRow: { width: '100%' },
  // A definite width, so the logo shrinks inside a narrow frame.
  heroContainer: { width: '100%', alignItems: 'center' },
  // "auto", not undefined: on the web the picture would keep its full height and
  // cover the notices above it.
  picture: { width: '100%', height: 'auto' },
  subtitle: {
    color: colors.textMuted,
    fontSize: 15,
  },
}));
