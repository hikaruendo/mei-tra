import { Text } from '@/components/ui/Text';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { themedStyles, useTheme } from '@/theme/themed';

export function SupportSendButton({
  label,
  text,
  loading,
  disabled,
  onPress,
}: {
  label: string;
  text: string;
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const inactive = disabled || loading;
  const ink = inactive ? colors.textMuted : colors.onAccent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        inactive && styles.disabled,
        pressed && !inactive && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={ink} />
      ) : (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke={ink}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="m22 2-7 20-4-9L2 9 22 2Z" />
            <Path d="M22 2 11 13" />
          </Svg>
        </View>
      )}
      <Text style={[styles.label, inactive && styles.disabledLabel]}>
        {text}
      </Text>
    </Pressable>
  );
}
const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  button: {
    minWidth: 84,
    minHeight: 58,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.gold,
  },
  disabled: { backgroundColor: 'transparent', borderColor: colors.border },
  pressed: { opacity: 0.85 },
  label: { color: colors.onAccent, fontSize: 14, fontWeight: '700' },
  disabledLabel: { color: colors.textMuted },
}));
