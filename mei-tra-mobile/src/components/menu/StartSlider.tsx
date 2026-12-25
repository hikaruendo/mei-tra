import { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

import { Star } from './Star';

const STAR = 60;
const INSET = 8;
const BORDER = 1.5;
/** Share of the track the star has to travel to count as a slide. */
const COMMIT_RATIO = 0.6;

/** Slide the star into the place on the right, or just tap, to start. */
export function StartSlider({ onStart }: { onStart: () => void }) {
  const styles = useStyles();
  const [trackWidth, setTrackWidth] = useState(0);
  const travel = Math.max(0, trackWidth - STAR - (INSET + BORDER) * 2);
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
        <View style={styles.place}>
          <Star outline size={STAR} />
        </View>
        <Text style={styles.label}>{t('menu.start')}</Text>
        <Animated.View style={[styles.star, { transform: [{ translateX: offset }] }]}>
          <Star size={STAR} />
        </Animated.View>
      </Pressable>
    </View>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  wrap: { width: '100%', alignSelf: 'center' },
  track: {
    minHeight: STAR + INSET * 2,
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: BORDER,
    borderColor: palette.accent.base,
    backgroundColor: palette.surface.raised,
  },
  pressed: { opacity: 0.8 },
  label: {
    paddingHorizontal: STAR + INSET * 2,
    paddingVertical: INSET,
    color: palette.text.primary,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  place: { position: 'absolute', right: INSET },
  star: { position: 'absolute', left: INSET },
}));
