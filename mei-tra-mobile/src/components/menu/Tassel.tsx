import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { darkPalette } from '@/theme/palette';

// The same brass and cloth in both themes, like the cushion it hangs from.
const { brass, cloth } = darkPalette;
const EDGE = '#6d5524';

export const TASSEL_WIDTH = 40;
export const TASSEL_HEIGHT = 74;

/** A brass tassel on `cord` points of its own cord. */
export function Tassel({ cord }: { cord: number }) {
  return (
    <Svg height={cord + TASSEL_HEIGHT} viewBox={`-20 ${-cord} 40 ${cord + TASSEL_HEIGHT}`} width={TASSEL_WIDTH}>
      <Rect fill={EDGE} height={cord + 8} width={6} x={-3} y={-cord} />
      <Rect fill={brass.shade} height={cord + 8} width={2} x={-2} y={-cord} />
      <G transform="scale(1.2)">
        <Circle cy={10} fill={brass.lit} r={6.5} stroke={EDGE} />
        <Path d="M-7 16Q0 12 7 16L8 25H-8Z" fill={brass.base} />
        <Path d="M-8 25H8L13 56Q0 60-13 56Z" fill={brass.lit} />
        <Path d="M-4 26L-6 57M0 26V58M4 26L6 57" fill="none" stroke={brass.shade} strokeWidth={1.6} />
        <Path d="M-9 21H9V25H-9Z" fill={cloth.lit} />
      </G>
    </Svg>
  );
}
