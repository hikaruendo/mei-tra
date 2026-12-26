import { Image } from 'expo-image';
import { useCallback, useRef, useState } from 'react';
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useIdleMotion } from '@/hooks/useIdleMotion';
import { useTheme } from '@/theme/themed';

/** Drawn by scripts/home-garden/build.mjs. */
const PICTURES = {
  dark: {
    shoji: require('../../../assets/images/home-shoji-dark.webp'),
    garden: require('../../../assets/images/home-garden-dark.webp'),
    far: require('../../../assets/images/home-petal-far-dark.webp'),
    near: require('../../../assets/images/home-petal-near-dark.webp'),
  },
  light: {
    shoji: require('../../../assets/images/home-shoji-light.webp'),
    garden: require('../../../assets/images/home-garden-light.webp'),
    far: require('../../../assets/images/home-petal-far-light.webp'),
    near: require('../../../assets/images/home-petal-near-light.webp'),
  },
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
}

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
    };
  });
const FAR = petals(48, 13, 2);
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
  const picture = PICTURES[useTheme().name][near ? 'near' : 'far'];
  if (!wind) return null;
  return (
    <View aria-hidden style={styles.layer} testID={near ? 'petals-near' : 'petals-far'}>
      {(near ? NEAR : FAR).map(({ from, drift, size, falls, phase, spin }, index) => {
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
            <Image accessible={false} source={picture} style={{ width: size, height: size }} />
          </Animated.View>
        );
      })}
    </View>
  );
}

/** How much of the screen's width each door slides. A strip of it stays, as a frame. */
const SLIDE = 0.45;

/** A garden under cherry trees behind two shoji doors, which part as `open` goes from 0 to 1. */
export function ShojiGarden({ open }: { open: Animated.Value }) {
  const { width } = useWindowDimensions();
  const { garden, shoji } = PICTURES[useTheme().name];
  const slid = open.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0, width * SLIDE] });
  const scale = open.interpolate({ inputRange: [0, 1], outputRange: [1.08, 1] });
  return (
    <View aria-hidden style={styles.layer} testID="shoji-garden">
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale }] }]}>
        <Image accessible={false} contentFit="cover" contentPosition="top" source={garden} style={StyleSheet.absoluteFill} />
      </Animated.View>
      {(['left', 'right'] as const).map((side) => (
        <Animated.View
          key={side}
          style={[
            styles.door,
            { [side]: 0, transform: [{ translateX: side === 'left' ? Animated.multiply(slid, -1) : slid }] },
          ]}
        >
          <Image
            accessible={false}
            contentFit="cover"
            contentPosition="top"
            source={shoji}
            style={[styles.doorPicture, { [side]: 0, width }]}
          />
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden', pointerEvents: 'none' },
  door: { position: 'absolute', top: 0, bottom: 0, width: '50%', overflow: 'hidden' },
  doorPicture: { position: 'absolute', top: 0, bottom: 0 },
  petal: { position: 'absolute', top: 0, left: 0 },
});
