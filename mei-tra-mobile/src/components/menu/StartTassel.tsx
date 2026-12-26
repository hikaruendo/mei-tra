import { useCallback, useMemo, useRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Tassel, TASSEL_HEIGHT, TASSEL_WIDTH } from './Tassel';
import { Text } from '@/components/ui/Text';
import { useStartSounds } from '@/hooks/useStartSounds';
import { t } from '@/i18n';
import { themedStyles, useTheme } from '@/theme/themed';

/** How far down the tassel has to be let go to start. */
const COMMIT = 42;
/** Up to here the tassel follows the finger; past it the cord resists. */
const FREE = 60;
const LIMIT = 84;
/** Cord above the tassel: what shows at the longest pull, and an end to hide behind the cushion. */
const CORD = 150;
/** The part of the row that takes the pull. Beside it the page still scrolls. */
const GRIP_WIDTH = 96;
/** A touch that moves less than this is a tap. */
const TAP = 6;

const stretch = (dy: number) =>
  Math.max(0, dy < FREE ? dy : Math.min(LIMIT, FREE + (dy - FREE) * 0.3));

/** The tassel under the cushion: pull it down and let go to start. A tap only shows the way. */
export function StartTassel({ onStart }: { onStart: () => void }) {
  const { palette } = useTheme();
  const styles = useStyles();
  const { playPull, playOpen } = useStartSounds();
  const offset = useRef(new Animated.Value(0)).current;

  // The grip takes every touch before the Pressable inside it, so neither a tap nor
  // the scrolling page gets it. What still reaches onPress comes from a screen reader
  // or a keyboard, which cannot pull. On the web the browser also sends a click right
  // after a touch; the flag drops that one and then clears itself.
  const touched = useRef(false);
  const pulling = useRef(false);

  const start = useCallback(() => {
    playOpen();
    onStart();
  }, [onStart, playOpen]);

  const pan = useMemo(() => {
    const swingBack = () =>
      Animated.spring(offset, { toValue: 0, speed: 16, bounciness: 12, useNativeDriver: true }).start();
    const letGo = () => { setTimeout(() => { touched.current = false; }, 0); };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => true,
      onPanResponderGrant: () => {
        touched.current = true;
        pulling.current = false;
        offset.stopAnimation();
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
  }, [offset, playPull, start]);

  return (
    <View style={styles.row}>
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
          <Animated.View style={[styles.tassel, { transform: [{ translateY: offset }] }]} testID="start-tassel">
            <Tassel cord={CORD} />
          </Animated.View>
        </Pressable>
      </View>
      <View aria-hidden style={styles.copy}>
        <View>
          <Text style={styles.label}>{t('menu.start')}</Text>
          <Text style={styles.how}>{t('menu.startPull')}</Text>
        </View>
        <View>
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
        </View>
      </View>
    </View>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  row: { width: '100%', minHeight: TASSEL_HEIGHT + 4, justifyContent: 'center' },
  grip: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: GRIP_WIDTH, marginLeft: -GRIP_WIDTH / 2 },
  target: { flex: 1 },
  tassel: { position: 'absolute', top: -CORD, left: '50%', marginLeft: -TASSEL_WIDTH / 2 },
  copy: {
    pointerEvents: 'none',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginLeft: '50%',
    paddingLeft: TASSEL_WIDTH / 2 + 16,
  },
  label: { color: palette.text.primary, fontSize: 20, fontWeight: '800' },
  how: { color: palette.text.secondary, fontSize: 13, lineHeight: 18 },
}));
