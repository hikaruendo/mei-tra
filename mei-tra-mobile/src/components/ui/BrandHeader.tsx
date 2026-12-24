import { Text } from '@/components/ui/Text';
import { Image, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/colors';
import { getLocale, t } from '@/i18n';

const wordmarks = {
  ja: require('../../../assets/images/meitra-header-dark.png'),
  en: require('../../../assets/images/meitra-header-en-dark.png'),
};

// The home's own logo: "明専トランプ" in two lines, or "Meitra" alone.
const heroMarks = {
  ja: { source: require('../../../assets/images/meitra-hero-dark.png'), ratio: 760 / 524 },
  en: { source: require('../../../assets/images/meitra-hero-en-dark.png'), ratio: 532 / 195 },
};

interface BrandHeaderProps {
  size?: 'header' | 'hero';
  subtitle?: string;
}

export function BrandHeader({ subtitle, size = 'header' }: BrandHeaderProps) {
  const hero = size === 'hero' ? heroMarks[getLocale()] : null;
  return (
    <View style={[styles.container, hero && styles.heroContainer]}>
      <Image
        source={hero ? hero.source : wordmarks[getLocale()]}
        style={hero ? [styles.hero, { aspectRatio: hero.ratio }] : styles.wordmark}
        resizeMode="contain"
        accessible
        accessibilityLabel={t(hero ? 'common.homeLogo' : 'common.appName')}
      />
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
  wordmark: { width: 212, maxWidth: '100%', height: 48 },
  // A definite width, so the wordmark shrinks inside a narrow frame.
  heroContainer: { width: '100%', alignItems: 'center' },
  // "auto", not undefined: on the web the picture would keep its full height and
  // cover the notices above it.
  hero: { width: '100%', height: 'auto' },
  subtitle: {
    color: colors.textMuted,
    fontSize: 15,
  },
});
