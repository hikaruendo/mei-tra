import { createContext, forwardRef, useContext } from 'react';
import {
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  type TextInputInstance,
  type TextInstance,
  type TextProps,
  type TextInputProps,
  type TextStyle,
} from 'react-native';
import { useTextScale } from '@/context/FontSizeContext';

const NestedTextContext = createContext(false);

/** 明示された文字サイズと行高を拡大し、入れ子では継承サイズを二重に拡大しない。 */
function scaledTypography(
  style: TextProps['style'],
  scale: number,
  nested = false,
): TextStyle {
  const flattened = StyleSheet.flatten(style);
  const fontSize = flattened?.fontSize ?? (nested ? undefined : 14);
  return {
    ...(fontSize === undefined ? {} : { fontSize: fontSize * scale }),
    ...(flattened?.lineHeight === undefined ? {} : { lineHeight: flattened.lineHeight * scale }),
  };
}

export const Text = forwardRef<TextInstance, TextProps>(function Text({ style, ...props }, ref) {
  const scale = useTextScale();
  const nested = useContext(NestedTextContext);
  return (
    <NestedTextContext.Provider value={true}>
      <NativeText ref={ref} style={[style, scaledTypography(style, scale, nested)]} {...props} />
    </NestedTextContext.Provider>
  );
});

export const TextInput = forwardRef<TextInputInstance, TextInputProps>(
  function TextInput({ style, ...props }, ref) {
    const scale = useTextScale();
    return (
      <NativeTextInput ref={ref} style={[style, scaledTypography(style, scale)]} {...props} />
    );
  },
);
