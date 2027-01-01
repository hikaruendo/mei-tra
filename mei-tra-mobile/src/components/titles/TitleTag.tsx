import type { PlayerTitleLabel } from '@meitra/contracts/titles';
import { StyleSheet, View } from 'react-native';

import { TitleIcon } from './TitleIcon';
import { Text } from '@/components/ui/Text';
import { getLocale, t } from '@/i18n';
import { raw } from '@/theme';
import { themedStyles } from '@/theme/themed';

const PICTURE_SIZE = 42;

/** プレイヤー情報の枠の下の縁に付ける、本人が付けている称号の札。付けていなければ破線の札。 */
export function TitleTag({ title }: { title: PlayerTitleLabel | null }) {
  const styles = useStyles();
  const name = title?.name[getLocale()];
  return (
    <View
      accessible
      accessibilityLabel={name ? t('titles.seatLabel', { title: name }) : undefined}
      pointerEvents="none"
      style={styles.tag}
    >
      {title ? <View style={styles.picture}><TitleIcon size={PICTURE_SIZE} title={title.key} /></View> : null}
      <View style={[styles.plate, !title && styles.emptyPlate]}>
        <Text numberOfLines={1} style={[styles.name, !title && styles.emptyName]}>{name ?? t('titles.none')}</Text>
      </View>
    </View>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  // 枠の下の縁の右寄りに、縁をまたいで付く。
  tag: {
    position: 'absolute',
    bottom: -PICTURE_SIZE / 2,
    right: 14,
    height: PICTURE_SIZE,
    maxWidth: '90%',
    flexDirection: 'row',
    alignItems: 'center',
  },
  picture: { zIndex: 1 },
  // 札の地はどちらの配色でも同じ真鍮色なので、字の色も変えない。
  plate: {
    flexShrink: 1,
    marginLeft: -PICTURE_SIZE / 2,
    paddingVertical: 5,
    paddingRight: 12,
    paddingLeft: PICTURE_SIZE / 2 + 8,
    borderRadius: 999,
    backgroundColor: raw.brass300,
  },
  emptyPlate: {
    marginLeft: 0,
    paddingLeft: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: palette.text.secondary,
    backgroundColor: palette.surface.raised,
  },
  name: { color: '#2b2111', fontSize: 14, fontWeight: '800' },
  emptyName: { color: palette.text.secondary },
}));
