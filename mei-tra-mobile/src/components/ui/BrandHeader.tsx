import { Text } from '@/components/ui/Text';
import { Image, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/colors';
import { getLocale, t } from '@/i18n';

const wordmarks = {
  ja: require('../../../assets/images/meitra-header-dark.png'),
  en: require('../../../assets/images/meitra-header-en-dark.png'),
};

const stackedMarks = {
  ja: require('../../../assets/images/meitra-header-stacked-dark.png'),
  en: require('../../../assets/images/meitra-header-en-stacked-dark.png'),
};

interface BrandHeaderProps {
  size?: 'header' | 'hero';
  subtitle?: string;
}

export function BrandHeader({ subtitle, size = 'header' }: BrandHeaderProps) {
  return (
    <View style={[styles.container, size === 'hero' && styles.heroContainer]}>
      <Image
        source={(size === 'hero' ? stackedMarks : wordmarks)[getLocale()]}
        style={size === 'hero' ? styles.hero : styles.wordmark}
        resizeMode="contain"
        accessible
        accessibilityLabel={t('common.appName')}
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
  hero: { width: '100%', height: undefined, aspectRatio: 692 / 244 },
  subtitle: {
    color: colors.textMuted,
    fontSize: 15,
  },
});
