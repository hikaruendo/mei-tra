import { useId } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/** Vertical gradient filling its parent. The parent clips it to its radius. */
export function GradientFill({ stops }: { stops: readonly string[] }) {
  const id = `fill${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg height="100%" pointerEvents="none" style={StyleSheet.absoluteFill} width="100%">
      <Defs>
        <LinearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          {stops.map((color, index) => (
            <Stop key={index} offset={index / Math.max(1, stops.length - 1)} stopColor={color} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect fill={`url(#${id})`} height="100%" width="100%" x="0" y="0" />
    </Svg>
  );
}
