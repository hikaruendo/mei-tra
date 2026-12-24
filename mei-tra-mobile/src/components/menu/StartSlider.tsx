import { useMemo, useRef, useState } from 'react';
import { Animated, Image, PanResponder, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { palette } from '@/theme/palette';

// The ace from the logo.
const ACE = require('../../../assets/images/meitra-card.png');
const CARD = { width: 48, height: 62 };
const INSET = 8;
const BORDER = 1.5;
/** Share of the track the card has to travel to count as a slide. */
const COMMIT_RATIO = 0.6;

/** Play the card into the place on the right, or just tap, to start. */
export function StartSlider({ onStart }: { onStart: () => void }) {
  const [trackWidth, setTrackWidth] = useState(0);
  const travel = Math.max(0, trackWidth - CARD.width - (INSET + BORDER) * 2);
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
        <View style={styles.place} />
        <Text style={styles.label}>{t('menu.start')}</Text>
        <Animated.View style={[styles.card, { transform: [{ translateX: offset }] }]}>
          <Image accessible={false} source={ACE} style={CARD} />
        </Animated.View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', alignSelf: 'center' },
  track: {
    minHeight: CARD.height + INSET * 2,
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: BORDER,
    borderColor: palette.accent.base,
    backgroundColor: palette.surface.raised,
  },
  pressed: { opacity: 0.8 },
  label: {
    paddingHorizontal: CARD.width + INSET * 2,
    paddingVertical: INSET,
    color: palette.text.primary,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  place: {
    position: 'absolute',
    right: INSET,
    ...CARD,
    borderRadius: 6,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: palette.accent.base,
  },
  card: {
    position: 'absolute',
    left: INSET,
    ...CARD,
    borderRadius: 6,
    boxShadow: '0 2px 5px rgba(0, 0, 0, 0.35)',
  },
});
