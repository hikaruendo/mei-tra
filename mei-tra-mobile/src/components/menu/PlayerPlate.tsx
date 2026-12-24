import { StyleSheet, View } from 'react-native';

import { GradientFill } from './GradientFill';
import { MenuAvatar } from './MenuAvatar';
import { FrameCorners } from './Ornaments';
import { Text } from '@/components/ui/Text';
import { palette } from '@/theme/palette';

/** The player's own portrait and name, with one line about them. */
export function PlayerPlate({ name, uri, note }: { name: string; uri?: string | null; note?: string }) {
  return (
    <View style={styles.plate}>
      <GradientFill stops={palette.menu.inset} />
      <FrameCorners size={18} />
      <MenuAvatar name={name} size={64} uri={uri} />
      <View style={styles.copy}>
        <Text numberOfLines={2} style={styles.name}>{name}</Text>
        {note ? <Text numberOfLines={2} style={styles.note}>{note}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  plate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderWidth: 2,
    borderColor: palette.menu.frame,
    borderRadius: 8,
    overflow: 'hidden',
  },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  name: { color: palette.text.primary, fontSize: 20, fontWeight: '800' },
  note: { color: palette.text.secondary, fontSize: 13, lineHeight: 18 },
});
