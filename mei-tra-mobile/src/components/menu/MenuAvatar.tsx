import { Image, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { themedStyles } from '@/theme/themed';

/** Square portrait on felt, as every menu screen shows a player. */
export function MenuAvatar({ name, uri, size }: { name: string; uri?: string | null; size: number }) {
  const styles = useStyles();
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

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  frame: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: palette.accent.base,
    backgroundColor: palette.surface.raised2,
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  initial: { color: palette.accent.strong, fontWeight: '800' },
}));
