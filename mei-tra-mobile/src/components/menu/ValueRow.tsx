import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { palette } from '@/theme/palette';

/** One label / value line of a record or rule table. */
export function ValueRow({ label, value, testID }: { label: string; value: string | number; testID?: string }) {
  return (
    <View accessibilityLabel={`${label}: ${value}`} accessible style={styles.row} testID={testID}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: 6,
  },
  label: { flexShrink: 1, color: palette.text.primary, fontSize: 16 },
  value: { flexShrink: 1, color: palette.accent.strong, fontSize: 18, fontWeight: '800', textAlign: 'right' },
});
