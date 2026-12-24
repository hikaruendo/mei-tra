import { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { GradientFill } from './GradientFill';
import { MENU_DISPLAY_FONT } from './MenuScaffold';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { palette } from '@/theme/palette';

const CHIP = 52;
const INSET = 5;
/** Share of the track the chip has to travel to count as a slide. */
const COMMIT_RATIO = 0.6;

/** Slide the chip to the right, or just tap, to go and play. */
export function StartSlider({ onStart }: { onStart: () => void }) {
  const [trackWidth, setTrackWidth] = useState(0);
  const travel = Math.max(0, trackWidth - CHIP - INSET * 2);
  const offset = useRef(new Animated.Value(0)).current;

  // On the web the browser still sends a click right after a drag. The flag has
  // to clear itself: a screen reader's press arrives without a press-in.
  const dragged = useRef(false);

  // The handlers sit on a parent of the Pressable: a drag takes the gesture
  // over from it, and a touch that never moves stays an ordinary press.
  const pan = useMemo(() => {
    const clamp = (dx: number) => Math.min(travel, Math.max(0, dx));
    const settle = () => {
      offset.setValue(0);
      setTimeout(() => { dragged.current = false; }, 0);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) =>
        Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy),
      onPanResponderGrant: () => { dragged.current = true; },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { dx }) => offset.setValue(clamp(dx)),
      onPanResponderRelease: (_, { dx }) => {
        settle();
        if (travel > 0 && clamp(dx) >= travel * COMMIT_RATIO) onStart();
      },
      onPanResponderTerminate: settle,
    });
  }, [offset, onStart, travel]);

  return (
    <View {...pan.panHandlers} style={styles.wrap}>
      <Pressable
        accessibilityHint={t('menu.startHint')}
        accessibilityLabel={t('menu.start')}
        accessibilityRole="button"
        onLayout={({ nativeEvent }) => setTrackWidth(nativeEvent.layout.width)}
        onPress={() => { if (!dragged.current) onStart(); }}
        style={({ pressed }) => [styles.track, pressed && styles.pressed]}
        testID="home-start"
      >
        <GradientFill stops={palette.menu.plate} />
        <Text style={styles.label}>START</Text>
        <Animated.View style={[styles.chip, { transform: [{ translateX: offset }] }]}>
          <Svg height={CHIP} viewBox="-26 -26 52 52" width={CHIP}>
            <Circle fill={palette.menu.cta[0]} r={25} />
            <Circle
              fill="none"
              r={21.5}
              stroke={palette.menu.onCta}
              strokeDasharray="11.26 11.26"
              strokeWidth={6}
            />
            <Circle fill={palette.menu.cta[1]} r={16} stroke={palette.menu.ornament} strokeWidth={1.5} />
            <Path d="M-5 -8 L8 0 L-5 8 Z" fill={palette.menu.onCta} />
          </Svg>
        </Animated.View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 320, alignSelf: 'center' },
  track: {
    minHeight: CHIP + INSET * 2 + 4,
    justifyContent: 'center',
    borderRadius: 40,
    borderWidth: 2,
    borderColor: palette.menu.frame,
    overflow: 'hidden',
  },
  pressed: { opacity: 0.8 },
  label: {
    paddingLeft: CHIP + INSET,
    paddingRight: INSET * 2,
    color: palette.menu.title,
    fontFamily: MENU_DISPLAY_FONT,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: 5,
    textAlign: 'center',
  },
  chip: { position: 'absolute', left: INSET },
});
