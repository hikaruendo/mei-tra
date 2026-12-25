import { StyleSheet, View, type ViewStyle } from 'react-native';

import { themedStyles } from '@/theme/themed';

export function UpdateDot({ style }: { style?: ViewStyle }) {
  const styles = useStyles();
  return <View style={[styles.dot, style]} testID="support-update-dot" />;
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.updateDot,
    borderWidth: 2,
    borderColor: colors.background,
  },
}));
