import type { PlayerTitleLabel } from '@meitra/contracts/titles';
import { StyleSheet, View } from 'react-native';

import { TitleIcon } from './TitleIcon';
import { Text } from '@/components/ui/Text';
import { getLocale, t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

interface WornTitleProps {
  title: PlayerTitleLabel;
  fontSize: number;
  align?: 'center' | 'left';
}

/** 対局中の席の角に重ねる称号。名前は読み上げだけにする。 */
export function TitleBadge({ title, size }: { title: PlayerTitleLabel; size: number }) {
  return (
    <View
      accessible
      accessibilityLabel={t('titles.seatLabel', { title: title.name[getLocale()] })}
      testID={`worn-title-${title.key}`}
    >
      <TitleIcon size={size} title={title.key} />
    </View>
  );
}

/** 名前の下に出す、本人が付けている称号。 */
export function WornTitle({ title, fontSize, align = 'center' }: WornTitleProps) {
  const styles = useStyles();
  const name = title.name[getLocale()];
  return (
    <View
      accessible
      accessibilityLabel={t('titles.seatLabel', { title: name })}
      style={[styles.row, align === 'left' && styles.left]}
      testID={`worn-title-${title.key}`}
    >
      <TitleIcon size={Math.round(fontSize * 1.6)} title={title.key} />
      <Text numberOfLines={1} style={[styles.name, { fontSize }]}>{name}</Text>
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, maxWidth: '100%' },
  left: { justifyContent: 'flex-start' },
  name: { flexShrink: 1, color: colors.textMuted, fontWeight: '700' },
}));
