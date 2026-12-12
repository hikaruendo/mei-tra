import { StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

type FlatStyle = ViewStyle & TextStyle;

// Test renderers type props loosely, so this reads a rendered `style` prop as plain values.
// A missing style fails the test, as StyleSheet.flatten(undefined) did in assertions.
export function flattenStyle(style: unknown): FlatStyle {
  const flat = StyleSheet.flatten(style as StyleProp<FlatStyle>);
  if (!flat) throw new Error('The rendered element has no style.');
  return flat;
}
