import type { PropsWithChildren, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { EnlargeableAvatar } from './EnlargeableAvatar';
import { MenuAvatar } from './MenuAvatar';
import { CardBackFrame } from './Motifs';
import { Text } from '@/components/ui/Text';
import { themedStyles } from '@/theme/themed';

/** The player's own portrait and name, with one line about them. */
export function PlayerPlate({ name, uri, note, enlargeable = false, sticker, children }: PropsWithChildren<{ name: string; uri?: string | null; note?: string; enlargeable?: boolean; sticker?: ReactNode }>) {
  const styles = useStyles();
  // 顔とシールの間に収まらない名前は、下の段で横幅いっぱいに出す。
  const below = sticker != null && [...name].length > 10;
  const copy = (
    <View style={below ? styles.copyBelow : styles.copy}>
      <Text numberOfLines={sticker ? undefined : 2} style={styles.name}>{name}</Text>
      {note ? <Text numberOfLines={2} style={styles.note}>{note}</Text> : null}
      {children}
    </View>
  );
  return (
    <View style={[styles.plate, sticker != null && styles.stickered, below && styles.wrapped]}>
      <CardBackFrame />
      {enlargeable && uri
        ? <EnlargeableAvatar name={name} size={64} uri={uri} />
        : <MenuAvatar name={name} size={64} uri={uri} />}
      {below ? null : copy}
      {sticker}
      {below ? copy : null}
    </View>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  plate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderWidth: 1.5,
    borderColor: palette.accent.base,
    borderRadius: 14,
    backgroundColor: palette.surface.raised2,
  },
  // 上の縁からはみ出すシールのぶん。
  stickered: { marginTop: 24 },
  wrapped: { flexWrap: 'wrap', justifyContent: 'space-between' },
  copyBelow: { width: '100%', gap: 4 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  name: { color: palette.text.primary, fontSize: 20, fontWeight: '800' },
  note: { color: palette.text.secondary, fontSize: 13, lineHeight: 18 },
}));
