import { Text } from '@/components/ui/Text';
import { Image, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/colors';
import { getLocale, t } from '@/i18n';

// "明専トランプ" in two lines, or "Meitra" alone.
const logos = {
  ja: { source: require('../../../assets/images/meitra-hero-dark.png'), ratio: 760 / 524, headerHeight: 76 },
  en: { source: require('../../../assets/images/meitra-hero-en-dark.png'), ratio: 532 / 195, headerHeight: 52 },
};

// The framed ace, also on the home's start button.
const card = require('../../../assets/images/meitra-card.png');
const CARD_RATIO = 352 / 456;
const CARD_HEIGHT = 76;

interface BrandHeaderProps {
  /** Puts the ace to the left of the logo. */
  withCard?: boolean;
  size?: 'header' | 'hero';
  subtitle?: string;
}

export function BrandHeader({ subtitle, size = 'header', withCard = false }: BrandHeaderProps) {
  const hero = size === 'hero';
  const { headerHeight, ratio, source } = logos[getLocale()];
  return (
    <View style={[styles.container, hero && styles.heroContainer]}>
      <View style={[styles.logoRow, hero && styles.heroRow]}>
        {withCard ? (
          <Image
            source={card}
            style={styles.card}
            resizeMode="contain"
            accessible={false}
          />
        ) : null}
        <Image
          source={source}
          style={hero
            ? [styles.hero, { aspectRatio: ratio }]
            : { width: headerHeight * ratio, height: headerHeight }}
          resizeMode="contain"
          accessible
          accessibilityLabel={t('common.logo')}
        />
      </View>
      {subtitle ? (
        <Text numberOfLines={2} style={styles.subtitle}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 4,
    flexShrink: 1,
    minWidth: 0,
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroRow: { width: '100%' },
  card: { width: CARD_HEIGHT * CARD_RATIO, height: CARD_HEIGHT },
  // A definite width, so the logo shrinks inside a narrow frame.
  heroContainer: { width: '100%', alignItems: 'center' },
  // "auto", not undefined: on the web the picture would keep its full height and
  // cover the notices above it.
  hero: { width: '100%', height: 'auto' },
  subtitle: {
    color: colors.textMuted,
    fontSize: 15,
  },
});
