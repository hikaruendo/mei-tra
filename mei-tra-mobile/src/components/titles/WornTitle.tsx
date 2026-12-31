import type { PlayerTitleKey } from '@meitra/contracts/titles';
import { StyleSheet, View } from 'react-native';

import { TitleIcon } from './TitleIcon';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

interface WornTitleProps {
  title: PlayerTitleKey;
  fontSize: number;
  align?: 'center' | 'left';
}

/** 席の名前の下に出す、本人が付けている称号。 */
export function WornTitle({ title, fontSize, align = 'center' }: WornTitleProps) {
  const styles = useStyles();
  const name = t(`titles.names.${title}`);
  return (
    <View
      accessible
      accessibilityLabel={t('titles.seatLabel', { title: name })}
      style={[styles.row, align === 'left' && styles.left]}
      testID={`worn-title-${title}`}
    >
      <TitleIcon size={Math.round(fontSize * 1.6)} title={title} />
      <Text numberOfLines={1} style={[styles.name, { fontSize }]}>{name}</Text>
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, maxWidth: '100%' },
  left: { justifyContent: 'flex-start' },
  name: { flexShrink: 1, color: colors.textMuted, fontWeight: '700' },
}));
