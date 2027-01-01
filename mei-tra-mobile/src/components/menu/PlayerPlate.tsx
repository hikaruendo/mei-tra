import type { PropsWithChildren, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { EnlargeableAvatar } from './EnlargeableAvatar';
import { MenuAvatar } from './MenuAvatar';
import { CardBackFrame } from './Motifs';
import { Text } from '@/components/ui/Text';
import { themedStyles } from '@/theme/themed';

/** The player's own portrait and name, with one line about them. */
export function PlayerPlate({ name, uri, note, enlargeable = false, titleTag, children }: PropsWithChildren<{ name: string; uri?: string | null; note?: string; enlargeable?: boolean; titleTag?: ReactNode }>) {
  const styles = useStyles();
  return (
    <View style={[styles.plate, titleTag != null && styles.tagged]}>
      <CardBackFrame />
      {enlargeable && uri
        ? <EnlargeableAvatar name={name} size={64} uri={uri} />
        : <MenuAvatar name={name} size={64} uri={uri} />}
      <View style={styles.copy}>
        <Text numberOfLines={titleTag ? undefined : 2} style={styles.name}>{name}</Text>
        {note ? <Text numberOfLines={2} style={styles.note}>{note}</Text> : null}
        {children}
      </View>
      {titleTag}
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
  // 下の縁をまたぐ札のぶん。上下の余白は、長い名前が札に重ならない幅。
  tagged: { marginBottom: 20, paddingVertical: 24 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  name: { color: palette.text.primary, fontSize: 20, fontWeight: '800' },
  note: { color: palette.text.secondary, fontSize: 13, lineHeight: 18 },
}));
