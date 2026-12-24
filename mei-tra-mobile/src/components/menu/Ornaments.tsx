import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { palette } from '@/theme/palette';

const gilt = palette.menu.ornament;

const SPADE =
  'M0 -9 C3 -5 8 -2 8 3 C8 7 3 8 1 5 C1 8 2 9 3 10 L-3 10 C-2 9 -1 8 -1 5 C-3 8 -8 7 -8 3 C-8 -2 -3 -5 0 -9 Z';
// One half of the crest; the other half is the same path mirrored.
const WING = [
  'M12 4 C34 -10 58 -12 80 0 C100 11 120 12 134 -1 C141 -8 139 -18 130 -18 C122 -18 120 -8 127 -6',
  'M16 10 C38 0 58 0 78 9 C96 17 114 18 128 10',
  'M54 -7 C60 -18 72 -21 78 -15 C82 -10 77 -4 72 -8',
  'M92 5 C100 -5 110 -7 115 -2',
];

/** Scrollwork with a spade in the middle, above and below the home wordmark. */
export function Crest({ flipped = false }: { flipped?: boolean }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.crest, flipped && styles.flipped]}
    >
      <Svg height="100%" viewBox="-146 -26 292 48" width="100%">
        <Path d={SPADE} fill={gilt} />
        {[undefined, 'scale(-1 1)'].map((transform) =>
          WING.map((d, index) => (
            <Path
              d={d}
              fill="none"
              key={`${transform}${index}`}
              stroke={index === 0 ? gilt : palette.menu.frame}
              strokeLinecap="round"
              strokeWidth={index === 0 ? 4 : 2.5}
              transform={transform}
            />
          )),
        )}
      </Svg>
    </View>
  );
}

const CORNERS = {
  topLeft: { top: 3, left: 3 },
  topRight: { top: 3, right: 3, transform: [{ scaleX: -1 }] },
  bottomLeft: { bottom: 3, left: 3, transform: [{ scaleY: -1 }] },
  bottomRight: { bottom: 3, right: 3, transform: [{ scaleX: -1 }, { scaleY: -1 }] },
} as const;

/** Four corner scrolls for a gilt frame. */
export function FrameCorners({ size = 26 }: { size?: number }) {
  return Object.entries(CORNERS).map(([name, position]) => (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      key={name}
      pointerEvents="none"
      style={[styles.corner, { width: size, height: size }, position]}
    >
      <Svg height="100%" viewBox="0 0 26 26" width="100%">
        <Path
          d="M1 25 L1 1 L25 1 M1 17 C9 17 9 9 5 9 C2 9 3 13 5 12 M17 1 C17 9 9 9 9 5 C9 2 13 3 12 5"
          fill="none"
          stroke={palette.menu.frame}
          strokeWidth={1.8}
        />
      </Svg>
    </View>
  ));
}

/** Rule with a curl beside a section heading. */
export function HeadingRule({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <View style={[styles.rule, mirrored && styles.mirrored]}>
      <View style={styles.line} />
      <Svg height={12} viewBox="0 0 26 12" width={26}>
        <Path
          d="M0 6 C8 6 10 1 15 1 C20 1 20 7 16 7 C13 7 13 4 15 4 M12 9 C17 12 22 10 25 6"
          fill="none"
          stroke={palette.menu.frame}
          strokeLinecap="round"
          strokeWidth={1.6}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  crest: { width: '100%', aspectRatio: 292 / 48 },
  flipped: { transform: [{ scaleY: -1 }] },
  corner: { position: 'absolute' },
  rule: { flex: 1, minWidth: 26, flexDirection: 'row', alignItems: 'center' },
  mirrored: { transform: [{ scaleX: -1 }] },
  line: { flex: 1, height: 1, backgroundColor: palette.menu.frameDim },
});
