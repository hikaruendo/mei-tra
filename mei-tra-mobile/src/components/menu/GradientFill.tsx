import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/**
 * Vertical gradient filling its parent. The parent clips it to its radius.
 * The wrapping View is needed because iOS and Android subtract the parent's padding from an absolute child's "100%".
 */
export function GradientFill({ stops }: { stops: readonly string[] }) {
  const id = `fill${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg height="100%" width="100%">
        <Defs>
          <LinearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            {stops.map((color, index) => (
              <Stop key={index} offset={index / Math.max(1, stops.length - 1)} stopColor={color} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect fill={`url(#${id})`} height="100%" width="100%" x="0" y="0" />
      </Svg>
    </View>
  );
}
