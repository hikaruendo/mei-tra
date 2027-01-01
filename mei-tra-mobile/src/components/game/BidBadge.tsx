import type { TrumpType } from '@meitra/contracts/game';
import { StyleSheet, View } from 'react-native';

import { SuitMarks } from '@/components/game/SuitMarks';
import { Text } from '@/components/ui/Text';
import { useTextScale } from '@/context/FontSizeContext';
import { t } from '@/i18n';
import { trumpLabel } from '@/lib/trump-labels';
import { themedStyles } from '@/theme/themed';

interface BidBadgeProps {
  /** Left out where the row it takes would cover or shrink the field. */
  name?: string;
  trumpType: TrumpType;
  pairs: number;
  /** Inside a seat card, whose width is fixed. Large text then has room for the bid only. */
  inSeat?: boolean;
  testID?: string;
}

/** 吹いた人の席に付ける札。誰が、何を、何組で吹いたかを出す。 */
export function BidBadge({ name, trumpType, pairs, inSeat, testID }: BidBadgeProps) {
  const styles = useStyles();
  const textScale = useTextScale();
  return (
    <View style={[styles.badge, !name && styles.oneLine]} testID={testID}>
      {name || !inSeat || textScale === 1 ? (
        <Text numberOfLines={1} style={[styles.bidder, !name && styles.oneLineBidder]}>
          {name ? t('seat.bidder', { name }) : t('seat.bidMark')}
        </Text>
      ) : null}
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
  oneLine: { flexDirection: 'row', alignItems: 'center' },
  oneLineBidder: { flexShrink: 0, paddingHorizontal: 3, fontSize: 10 },
  oneLineBid: { flexGrow: 1, flexShrink: 1, minWidth: 0, fontSize: 10 },
}));
