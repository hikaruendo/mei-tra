import { Image } from 'expo-image';
import { useCallback, useMemo, useRef } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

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
/** The part of the row that takes the pull. Beside it the page still scrolls. */
const GRIP_WIDTH = 96;
/** A touch that moves less than this is a tap. */
const TAP = 6;
/** How long after a touch a busy browser may still send its click. */
const CLICK_WAIT = 400;

/** How far the tassel dips on its own to show that it can be pulled. */
const DIP = 14;

const stretch = (dy: number) =>
  Math.max(0, dy < FREE ? dy : Math.min(LIMIT, FREE + (dy - FREE) * 0.3));

/**
 * The tassel on the cushion's lower corner: pull it down and let go to start. A tap only
 * shows the way. `cloth` is the width the cushion's cloth is drawn at.
 */
export function StartTassel({ cloth, onStart }: { cloth: number; onStart: () => void }) {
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
      move(DIP, 380, 1600), move(0, 300), move(DIP, 380), move(0, 420),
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

  return (
    <View style={[styles.row, { minHeight: cloth * TASSEL.below }]}>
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
              styles.tassel,
              {
                top: -cloth * TASSEL.above,
                width: cloth * TASSEL.width,
                height: cloth * TASSEL.height,
                marginLeft: (-cloth * TASSEL.width) / 2,
                transform: [{ translateY: Animated.add(offset, dip) }],
              },
            ]}
            testID="start-tassel"
          >
            <Image accessible={false} contentFit="fill" source={TASSEL.image} style={StyleSheet.absoluteFill} />
          </Animated.View>
        </Pressable>
      </View>
      <View aria-hidden style={[styles.copy, { paddingLeft: (cloth * TASSEL.width) / 2 + 2 }]}>
        <View style={styles.sign}>
          <View style={styles.veil} />
          <View>
            <Text style={styles.label}>{t('menu.start')}</Text>
            <Text style={styles.how}>{t('menu.startPull')}</Text>
          </View>
          <Animated.View style={{ transform: [{ translateY: dip }] }}>
            <Svg height={28} viewBox="0 0 21 28" width={21}>
              <Path
                d="M3 4L10.5 12L18 4M3 16L10.5 24L18 16"
                fill="none"
                stroke={palette.accent.base}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={3}
              />
            </Svg>
          </Animated.View>
        </View>
      </View>
    </View>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  row: { width: '100%', justifyContent: 'center' },
  grip: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: GRIP_WIDTH, marginLeft: -GRIP_WIDTH / 2 },
  target: { flex: 1 },
  // The browser would drag the picture itself away under a mouse.
  tassel: { position: 'absolute', left: '50%', pointerEvents: 'none' },
  // Large text may reach past the cushion's width.
  copy: { pointerEvents: 'none', alignItems: 'flex-start', marginLeft: '50%', marginRight: -32 },
  sign: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, paddingVertical: 6 },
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
  how: { color: palette.text.secondary, fontSize: 13, lineHeight: 18 },
}));
