import type { TrumpType } from '@meitra/contracts/game';
import { StyleSheet, View } from 'react-native';

import { SuitMarks } from '@/components/game/SuitMarks';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { trumpLabel } from '@/lib/trump-labels';
import { themedStyles } from '@/theme/themed';

interface BidBadgeProps {
  /** Left out where the row it takes would cover or shrink the field. */
  name?: string;
  trumpType: TrumpType;
  pairs: number;
  testID?: string;
}

/** 吹いた人の席に付ける札。誰が、何を、何組で吹いたかを出す。 */
export function BidBadge({ name, trumpType, pairs, testID }: BidBadgeProps) {
  const styles = useStyles();
  return (
    <View style={[styles.badge, !name && styles.oneLine]} testID={testID}>
      <Text numberOfLines={1} style={[styles.bidder, !name && styles.oneLineBidder]}>
        {name ? t('seat.bidder', { name }) : t('seat.bidMark')}
      </Text>
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        style={[styles.bid, !name && styles.oneLineBid]}
      >
        <SuitMarks>{t('seat.bid', { trump: trumpLabel(trumpType), pairs })}</SuitMarks>
      </Text>
    </View>
  );
}

/** 自分の席に付ける印。何を何組で吹いたかは盤の左上に出る。 */
export function BidMark({ testID }: { testID?: string }) {
  const styles = useStyles();
  return (
    <Text numberOfLines={1} style={[styles.bidder, styles.mark]} testID={testID}>
      {t('seat.bidMark')}
    </Text>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  badge: {
    alignSelf: 'stretch',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.backgroundElevated,
    overflow: 'hidden',
  },
  bidder: {
    paddingHorizontal: 4,
    paddingVertical: 1,
    color: colors.onAccent,
    backgroundColor: colors.gold,
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
  bid: {
    paddingHorizontal: 2,
    paddingVertical: 1,
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  mark: { alignSelf: 'center', borderRadius: 4, overflow: 'hidden' },
  oneLine: { flexDirection: 'row', alignItems: 'center' },
  oneLineBidder: { flexShrink: 0, paddingHorizontal: 3, fontSize: 10 },
  oneLineBid: { flex: 1, minWidth: 0, paddingHorizontal: 0, fontSize: 10 },
}));
