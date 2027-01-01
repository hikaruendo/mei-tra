import { StyleSheet } from 'react-native';

import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

/** 吹いた人の席に付ける印。自席・相手席で共通。何を何組で吹いたかは盤の左上に出る。 */
export function BidMark({ testID }: { testID?: string }) {
  const styles = useStyles();
  return (
    <Text numberOfLines={1} style={styles.mark} testID={testID}>
      {t('seat.bidMark')}
    </Text>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  mark: {
    alignSelf: 'center',
    paddingHorizontal: 2,
    paddingVertical: 1,
    borderRadius: 4,
    color: colors.onAccent,
    backgroundColor: colors.gold,
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
    overflow: 'hidden',
  },
}));
