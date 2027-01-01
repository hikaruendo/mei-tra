import type { PlayerTitleLabel } from '@meitra/contracts/titles';
import { StyleSheet, View } from 'react-native';

import { TitleIcon } from './TitleIcon';
import { Text } from '@/components/ui/Text';
import { getLocale, t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

const PICTURE_SIZE = 66;

/** プレイヤー情報の枠の右上に貼る、本人が付けている称号のシール。付けていなければ空の丸。 */
export function TitleSticker({ title }: { title: PlayerTitleLabel | null }) {
  const styles = useStyles();
  const name = title?.name[getLocale()];
  return (
    <View
      accessible
      accessibilityLabel={name ? t('titles.seatLabel', { title: name }) : undefined}
      style={styles.sticker}
    >
      <View style={title ? styles.picture : styles.emptyPicture}>
        {title ? <TitleIcon size={PICTURE_SIZE} title={title.key} /> : null}
      </View>
      <Text style={[styles.name, !title && styles.emptyName]}>{name ?? t('titles.none')}</Text>
    </View>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  // 幅を取ったまま枠の上へはみ出すので、長い名前はシールの手前で折り返す。
  sticker: { alignSelf: 'flex-start', alignItems: 'center', width: 72, marginTop: -38, gap: 4 },
  picture: { transform: [{ rotate: '10deg' }] },
  emptyPicture: {
    width: PICTURE_SIZE,
    height: PICTURE_SIZE,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: palette.text.secondary,
    borderRadius: PICTURE_SIZE / 2,
    backgroundColor: palette.surface.raised,
  },
  name: { color: palette.accent.text, fontSize: 13, fontWeight: '800', textAlign: 'center' },
  emptyName: { color: palette.text.secondary },
}));
