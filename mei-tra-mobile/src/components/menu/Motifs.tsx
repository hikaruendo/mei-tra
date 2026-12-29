import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';

import { themedStyles, useTheme } from '@/theme/themed';

const decorative = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
  pointerEvents: 'none',
} as const;

const REPEAT = 16;
const CORNERS = [[0, 0], [REPEAT, 0], [0, REPEAT], [REPEAT, REPEAT], [REPEAT / 2, REPEAT / 2]];

/** A strip of the cushion's cloth, woven with the same interlocking circles. */
export function ClothBand() {
  const { palette } = useTheme();
  const styles = useStyles();
  const id = `weave${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View {...decorative} style={styles.band}>
      <Svg height="100%" width="100%">
        <Defs>
          <Pattern height={REPEAT} id={id} patternUnits="userSpaceOnUse" width={REPEAT} x={0} y={0}>
            {CORNERS.map(([cx, cy]) => (
              <Circle
                cx={cx}
                cy={cy}
                fill="none"
                key={`${cx}-${cy}`}
                r={REPEAT / 2}
                stroke={palette.cloth.weave}
                strokeOpacity={0.7}
                strokeWidth={0.8}
              />
            ))}
          </Pattern>
        </Defs>
        <Rect fill={`url(#${id})`} height="100%" width="100%" />
      </Svg>
    </View>
  );
}

/** The inner line and four studs from the back of Meitra's own cards. `ink` draws them on a filled plate. */
export function CardBackFrame({ ink }: { ink?: string }) {
  const styles = useStyles();
  return (
    <View {...decorative} style={[styles.innerLine, ink && { borderColor: ink }]}>
      {STUDS.map((position, index) => <View key={index} style={[styles.stud, position, ink && { backgroundColor: ink }]} />)}
    </View>
  );
}

const STUDS = [
  { top: 4, left: 4 },
  { top: 4, right: 4 },
  { bottom: 4, left: 4 },
  { bottom: 4, right: 4 },
];

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  band: {
    height: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: palette.cloth.weave,
    backgroundColor: palette.cloth.base,
    overflow: 'hidden',
  },
  innerLine: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    borderRadius: 9,
  },
  stud: {
    position: 'absolute',
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: palette.accent.base,
  },
}));
