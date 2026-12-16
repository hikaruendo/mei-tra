import { Text } from '@/components/ui/Text';
import { Image, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/colors';
import { getLocale, t } from '@/i18n';

interface BrandHeaderProps {
  subtitle?: string;
}

export function BrandHeader({ subtitle }: BrandHeaderProps) {
  return (
    <View style={styles.container}>
      {getLocale() === 'ja' ? (
        <Image
          source={require('../../../assets/images/meitra-header-dark.png')}
          style={styles.wordmark}
          resizeMode="contain"
          accessible
          accessibilityLabel={t('common.appName')}
        />
      ) : (
        <View style={styles.brandRow}>
          <Image
            source={require('../../../assets/images/meitra-brand.png')}
            style={styles.mark}
            resizeMode="contain"
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <Text style={styles.logo}>{t('common.appName')}</Text>
        </View>
      )}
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
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wordmark: { width: 212, maxWidth: '100%', height: 48 },
  mark: { width: 44, height: 44 },
  logo: {
    color: colors.gold,
    fontSize: 27,
    fontWeight: '800',
    flexShrink: 1,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 15,
  },
});
