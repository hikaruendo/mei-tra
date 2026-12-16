import { Text } from '@/components/ui/Text';
import { Image, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/colors';
import { getLocale, t } from '@/i18n';

const wordmarks = {
  ja: require('../../../assets/images/meitra-header-dark.png'),
  en: require('../../../assets/images/meitra-header-en-dark.png'),
};

interface BrandHeaderProps {
  subtitle?: string;
}

export function BrandHeader({ subtitle }: BrandHeaderProps) {
  return (
    <View style={styles.container}>
      <Image
        source={wordmarks[getLocale()]}
        style={styles.wordmark}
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
  subtitle: {
    color: colors.textMuted,
    fontSize: 15,
  },
});
