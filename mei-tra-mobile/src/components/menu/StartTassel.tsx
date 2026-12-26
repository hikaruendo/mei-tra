import { Image } from 'expo-image';
import { useCallback, useMemo, useRef } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, Path, RadialGradient, Stop } from 'react-native-svg';

import { TASSEL } from './cushion-art';
import { Text } from '@/components/ui/Text';
import { useIdleMotion } from '@/hooks/useIdleMotion';
import { useStartSounds } from '@/hooks/useStartSounds';
import { t } from '@/i18n';
import { radius } from '@/theme/radius';
import { themedStyles, useTheme } from '@/theme/themed';

/** How far down the tassel has to be let go to start. */
const COMMIT = 42;
/** Up to here the tassel follows the finger; past it the cord resists. */
const FREE = 60;
const LIMIT = 84;
/** Room under the tassel for the arrows that hang below it. */
export const ARROWS = 38;
/** A touch that moves less than this is a tap. */
const TAP = 6;
/** How long after a touch a busy browser may still send its click. */
const CLICK_WAIT = 400;

/** How far the tassel dips on its own to show that it can be pulled. */
const DIP = 20;

const stretch = (dy: number) =>
  Math.max(0, dy < FREE ? dy : Math.min(LIMIT, FREE + (dy - FREE) * 0.3));

/**
 * The tassel on the cushion's lower corner: pull it down and let go to start. A tap only
 * shows the way. `cloth` is the width the cushion's cloth is drawn at. The whole row takes
 * the pull, and so does the cushion for `reach` above it; the page cannot scroll from there.
 */
export function StartTassel({ cloth, reach, onStart }: { cloth: number; reach: number; onStart: () => void }) {
  const { palette } = useTheme();
  const styles = useStyles();
  const { playPull, playOpen } = useStartSounds();
  const offset = useRef(new Animated.Value(0)).current;

  // Until it is used, the tassel dips now and then, and the arrows with it.
  const dip = useRef(new Animated.Value(0)).current;
  const used = useRef(false);
  const settle = useCallback(() => {
    Animated.timing(dip, { toValue: 0, duration: 120, useNativeDriver: true }).start();
  }, [dip]);
  const markUsed = useCallback(() => {
    used.current = true;
    settle();
  }, [settle]);
  useIdleMotion(useCallback(() => {
    if (used.current) return undefined;
    const move = (toValue: number, duration: number, delay = 0) =>
      Animated.timing(dip, { toValue, duration, delay, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    // A loop repeats from the value it began at.
    dip.setValue(0);
    const loop = Animated.loop(Animated.sequence([
      move(DIP, 380, 1100), move(0, 300), move(DIP, 380), move(0, 420),
    ]));
    loop.start();
    return loop;
  }, [dip]), settle);

  // The grip takes every touch before the Pressable inside it, so neither a tap nor
  // the scrolling page gets it. What still reaches onPress comes from a screen reader
  // or a keyboard, which cannot pull. On the web the browser also sends a click right
  // after a touch; the flag drops that one and then clears itself.
  const touched = useRef(false);
  const clearing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pulling = useRef(false);

  const start = useCallback(() => {
    markUsed();
    playOpen();
    onStart();
  }, [markUsed, onStart, playOpen]);

  const pan = useMemo(() => {
    const swingBack = () =>
      Animated.spring(offset, { toValue: 0, speed: 16, bounciness: 12, useNativeDriver: true }).start();
    const letGo = () => { clearing.current = setTimeout(() => { touched.current = false; }, CLICK_WAIT); };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => true,
      onPanResponderGrant: () => {
        clearTimeout(clearing.current);
        touched.current = true;
        pulling.current = false;
        offset.stopAnimation();
        markUsed();
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { dy }) => {
        if (!pulling.current && dy > TAP) {
          pulling.current = true;
          playPull();
        }
        offset.setValue(stretch(dy));
      },
      onPanResponderRelease: (_, { dx, dy }) => {
        letGo();
        if (Math.abs(dx) < TAP && Math.abs(dy) < TAP) {
          Animated.timing(offset, { toValue: 24, duration: 160, useNativeDriver: true })
            .start(({ finished }) => { if (finished) swingBack(); });
          return;
        }
        swingBack();
        if (dy >= COMMIT && dy > Math.abs(dx)) start();
      },
      onPanResponderTerminate: () => {
        letGo();
        swingBack();
      },
    });
  }, [markUsed, offset, playPull, start]);

  const hang = { transform: [{ translateY: Animated.add(offset, dip) }] };
  const glow = { width: cloth * 0.62, height: cloth * 0.56 };

  return (
    <View style={[styles.row, { marginTop: -reach, paddingTop: reach, minHeight: reach + cloth * TASSEL.below + ARROWS }]}>
      <View {...pan.panHandlers} style={styles.grip}>
        <Pressable
          accessibilityHint={t('menu.startHint')}
          accessibilityLabel={t('menu.start')}
          accessibilityRole="button"
          // Without it VoiceOver sends a touch, which the grip would take for a tap.
          onAccessibilityTap={start}
          onPress={() => { if (!touched.current) start(); }}
          style={styles.target}
          testID="home-start"
        >
          <Animated.View
            style={[
              styles.hung,
              glow,
              {
                top: reach + cloth * TASSEL.below * 0.55 - glow.height / 2,
                marginLeft: -glow.width / 2,
                opacity: dip.interpolate({ inputRange: [0, DIP], outputRange: [0.7, 1] }),
              },
            ]}
          >
            <Svg height="100%" preserveAspectRatio="none" viewBox="0 0 100 100" width="100%">
              <Defs>
                <RadialGradient cx="50%" cy="50%" id="start-glow" r="50%">
                  <Stop offset="0" stopColor={palette.brass.lit} stopOpacity={0.95} />
                  <Stop offset="0.4" stopColor={palette.brass.lit} stopOpacity={0.6} />
                  <Stop offset="1" stopColor={palette.brass.lit} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Ellipse cx={50} cy={50} fill="url(#start-glow)" rx={50} ry={50} />
            </Svg>
          </Animated.View>
          <Animated.View
            style={[
              styles.hung,
              {
                top: reach - cloth * TASSEL.above,
                width: cloth * TASSEL.width,
                height: cloth * TASSEL.height,
                marginLeft: (-cloth * TASSEL.width) / 2,
              },
              hang,
            ]}
            testID="start-tassel"
          >
            <Image accessible={false} contentFit="fill" source={TASSEL.image} style={StyleSheet.absoluteFill} />
          </Animated.View>
          <Animated.View
            style={[
              styles.hung,
              styles.arrows,
              {
                top: reach + cloth * TASSEL.below + 2,
                // Gone once the finger follows them.
                opacity: offset.interpolate({ inputRange: [0, COMMIT], outputRange: [1, 0], extrapolate: 'clamp' }),
              },
              hang,
            ]}
          >
            <Svg height={34} viewBox="0 0 40 34" width={40}>
              {[palette.brass.shade, palette.brass.lit].map((stroke, line) => (
                <Path
                  d="M6 5L20 15L34 5M6 18L20 28L34 18"
                  fill="none"
                  key={stroke}
                  stroke={stroke}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={line ? 5 : 9}
                />
              ))}
            </Svg>
          </Animated.View>
        </Pressable>
      </View>
      <View aria-hidden style={[styles.copy, { paddingLeft: (cloth * TASSEL.width) / 2 + 2 }]}>
        <View style={styles.sign}>
          <View style={styles.veil} />
          <Text style={styles.label}>{t('menu.start')}</Text>
          <Text style={styles.how}>{t('menu.startPull')}</Text>
        </View>
      </View>
    </View>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  row: { width: '100%', justifyContent: 'center' },
  grip: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  target: { flex: 1 },
  // The browser would drag the picture itself away under a mouse.
  hung: { position: 'absolute', left: '50%', pointerEvents: 'none' },
  arrows: { marginLeft: -20 },
  // Large text may reach past the cushion's width.
  copy: { pointerEvents: 'none', alignItems: 'flex-start', marginLeft: '50%', marginRight: -32 },
  sign: { marginBottom: ARROWS, paddingHorizontal: 12, paddingVertical: 7 },
  // Keeps the words readable on the garden.
  veil: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius.lg,
    backgroundColor: palette.surface.felt,
    opacity: 0.92,
  },
  label: { color: palette.text.primary, fontSize: 20, fontWeight: '800' },
  how: { color: palette.accent.strong, fontSize: 15, fontWeight: '700', lineHeight: 21 },
}));
