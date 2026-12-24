import { Image, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { palette } from '@/theme/palette';

/** Square portrait in a gilt frame, as every menu screen shows a player. */
export function MenuAvatar({ name, uri, size }: { name: string; uri?: string | null; size: number }) {
  const box = { width: size, height: size };
  return (
    <View style={[styles.frame, box]}>
      {uri ? (
        <Image source={{ uri }} style={styles.image} />
      ) : (
        <Text style={[styles.initial, { fontSize: size * 0.42 }]}>
          {name.charAt(0).toUpperCase()}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    borderWidth: 2,
    borderColor: palette.menu.frame,
    backgroundColor: palette.menu.plate[1],
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  initial: { color: palette.menu.title, fontWeight: '800' },
});
