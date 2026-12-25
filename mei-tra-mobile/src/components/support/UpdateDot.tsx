import { StyleSheet, View, type ViewStyle } from 'react-native';

import { colors } from '@/theme/colors';

export function UpdateDot({ style }: { style?: ViewStyle }) {
  return <View style={[styles.dot, style]} testID="support-update-dot" />;
}

const styles = StyleSheet.create({
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.updateDot,
    borderWidth: 2,
    borderColor: colors.background,
  },
});
