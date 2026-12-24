import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';

import { GradientFill } from './GradientFill';
import { palette } from '@/theme/palette';

export type MenuTone = 'hall' | 'ember';

/** Hall wallpaper: a gradient under a faint repeat of the four suits. */
export function MenuBackdrop({ tone = 'hall' }: { tone?: MenuTone }) {
  const id = `suits${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      <GradientFill stops={tone === 'ember' ? palette.menu.emberBackdrop : palette.menu.backdrop} />
      <Svg height="100%" style={StyleSheet.absoluteFill} width="100%">
        <Defs>
          <Pattern height={72} id={id} patternUnits="userSpaceOnUse" width={72} x={0} y={0}>
            <Path
              d="M18 8 C21 12 26 15 26 20 C26 24 21 25 19 22 L21 27 L15 27 L17 22 C15 25 10 24 10 20 C10 15 15 12 18 8 Z M54 27 C46 20 45 17 45 14 C45 9 52 9 54 14 C56 9 63 9 63 14 C63 17 62 20 54 27 Z M18 44 L25 54 L18 64 L11 54 Z M54 43 A5 5 0 0 1 57 52 A5 5 0 1 1 55 58 L57 64 L51 64 L53 58 A5 5 0 1 1 51 52 A5 5 0 0 1 54 43 Z M36 0 C30 12 30 24 36 36 C42 48 42 60 36 72 M0 36 C12 30 24 30 36 36 C48 42 60 42 72 36"
              fill={palette.menu.plate[0]}
              fillOpacity={0.13}
            />
          </Pattern>
        </Defs>
        <Rect fill={`url(#${id})`} height="100%" width="100%" x="0" y="0" />
      </Svg>
    </View>
  );
}
