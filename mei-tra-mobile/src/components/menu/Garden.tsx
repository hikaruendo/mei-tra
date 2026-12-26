import { Image } from 'expo-image';
import { useCallback, useRef, useState } from 'react';
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useIdleMotion } from '@/hooks/useIdleMotion';
import { useTheme } from '@/theme/themed';

/** Rendered by scripts/home-garden/build.mjs. */
const PICTURE = {
  dark: require('../../../assets/images/home-garden-night.webp'),
  light: require('../../../assets/images/home-garden-day.webp'),
};

/** One turn of the wind. Every petal falls a whole number of times in it, so it repeats unseen. */
const TURN = 28_000;
const GUSTS = 3;
/** The petals speed up and slow down together, between about 0.4 and 1.6 times the pace. */
const gusting = (time: number) =>
  time - (0.6 * Math.sin(2 * Math.PI * GUSTS * time)) / (2 * Math.PI * GUSTS);

interface Petal {
  /** Where it enters, in screen widths. The wind carries it to the left. */
  from: number;
  drift: number;
  size: number;
  falls: number;
  /** How far through its fall it is when the wind starts. */
  phase: number;
  spin: number;
  color: string;
}

const COLORS = ['#f6c3d0', '#fbdce3', '#efa9bb'];
const petals = (count: number, size: number, falls: number): Petal[] =>
  Array.from({ length: count }, (_, i) => {
    // The golden ratio spreads them without a visible pattern.
    const spread = (i * 0.618 + 0.2) % 1;
    return {
      from: 0.15 + 1.45 * spread,
      drift: 0.65 + 0.35 * ((i * 0.38) % 1),
      size: size * (0.75 + 0.5 * ((i * 0.77) % 1)),
      falls: falls + (i % 2),
      phase: (i + 0.5) / count,
      spin: i % 2 ? 1 : -1,
      color: COLORS[i % COLORS.length],
    };
  });
const FAR = petals(48, 11, 2);
const NEAR = petals(8, 19, 3);

/** The clock the petals fly by, or undefined while they should not. */
export function useWind(): Animated.Value | undefined {
  const clock = useRef(new Animated.Value(0)).current;
  const [blowing, setBlowing] = useState(false);
  useIdleMotion(
    useCallback(() => {
      setBlowing(true);
      // A loop repeats from the value it began at.
      clock.setValue(0);
      const wind = Animated.loop(Animated.timing(clock, {
        toValue: 1, duration: TURN, easing: gusting, useNativeDriver: true, isInteraction: false,
      }));
      wind.start();
      return wind;
    }, [clock]),
    useCallback(() => setBlowing(false), []),
  );
  return blowing ? clock : undefined;
}

/** Cherry petals in the wind: many small ones for behind the page, a few near ones for in front. */
export function Petals({ near = false, wind }: { near?: boolean; wind: Animated.Value | undefined }) {
  const { width, height } = useWindowDimensions();
  if (!wind) return null;
  return (
    <View aria-hidden style={styles.layer} testID={near ? 'petals-near' : 'petals-far'}>
      {(near ? NEAR : FAR).map(({ from, drift, size, falls, phase, spin, color }, index) => {
        const fall = Animated.modulo(Animated.add(Animated.multiply(wind, falls), phase), 1);
        const over = <T extends number | string>(outputRange: T[]) =>
          fall.interpolate<T>({ inputRange: outputRange.map((_, i) => i / (outputRange.length - 1)), outputRange });
        const x = (share: number, sway: number) => (from - drift * share) * width + sway * size;
        return (
          <Animated.View
            key={index}
            style={[
              styles.petal,
              {
                transform: [
                  { translateX: over([x(0, 0), x(0.2, 1.6), x(0.45, -1.4), x(0.7, 1.5), x(1, 0)]) },
                  { translateY: over([-2 * size, height + size]) },
                  { rotateZ: over(['0deg', `${spin * 200}deg`, `${spin * 360}deg`]) },
                  { rotateX: over(['0deg', `${360 * (1 + (index % 2))}deg`]) },
                  { rotateY: over(['-35deg', '40deg', '-20deg', '45deg']) },
                ],
              },
            ]}
          >
            <Svg height={size} viewBox="0 0 20 20" width={size}>
              <Path d="M10 20C3 16 1 8 5 2C6.5 0.5 8 1 10 3.5C12 1 13.5 0.5 15 2C19 8 17 16 10 20Z" fill={color} />
              <Path d="M10 20C8.5 14 8.5 9 10 3.5C11.5 9 11.5 14 10 20Z" fill="#fff" fillOpacity={0.45} />
            </Svg>
          </Animated.View>
        );
      })}
    </View>
  );
}

/** A Japanese garden under cherry trees, at night in the dark theme. */
export function GardenPicture() {
  const { name } = useTheme();
  return (
    <Image
      accessible={false}
      contentFit="cover"
      contentPosition="top"
      source={PICTURE[name]}
      style={StyleSheet.absoluteFill}
      testID="garden"
    />
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden', pointerEvents: 'none' },
  petal: { position: 'absolute', top: 0, left: 0 },
});
