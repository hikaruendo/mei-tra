import { StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

type FlatStyle = ViewStyle & TextStyle;

// Test renderers type props loosely, so this reads a rendered `style` prop as plain values.
export function flattenStyle(style: unknown): FlatStyle {
  return StyleSheet.flatten(style as StyleProp<FlatStyle>) ?? {};
}
