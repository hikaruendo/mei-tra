import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { MiniCard } from '@/components/game/MiniCard';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { MINI_CARD_DIMENSIONS } from '@/theme/cards';
import { themedStyles } from '@/theme/themed';

/** Tells the bid winner what the empty Negri frame beside it is for. */
export function NegriGuide() {
  const styles = useStyles();
  return (
    <View pointerEvents="none" style={styles.guide}>
      <Text
        accessibilityLiveRegion="polite"
        numberOfLines={2}
        style={styles.text}
        testID="negri-guide"
      >
        {t('board.negriGuide')}
      </Text>
    </View>
  );
}

/**
 * A face-down card that keeps travelling from the middle of the hand into the
 * Negri frame it is rendered in, to show where the Negri goes.
 */
export function NegriGuideCard({
  handCardHeight,
  handRef,
  reducedMotion,
}: {
  handCardHeight: number;
  /** The fan the card sets off from. */
  handRef: RefObject<ViewInstance | null>;
  reducedMotion: boolean | null;
}) {
  const ref = useRef<ViewInstance>(null);
  const [from, setFrom] = useState<{ x: number; y: number } | null>(null);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Null until the setting has been read, so the card waits rather than
    // moving for someone who turned motion off.
    if (reducedMotion !== false || from === null) return;
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 2400,
        easing: Easing.linear,
        // JS driver for the reason given in TurnClock.
        useNativeDriver: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [from, progress, reducedMotion]);

  if (reducedMotion !== false) return null;

  const measureStart = () =>
    ref.current?.measureInWindow((x, y, width, height) =>
      handRef.current?.measureInWindow((handX, handY, handWidth) =>
        setFrom({
          x: handX + handWidth / 2 - (x + width / 2),
          y: handY + handCardHeight / 2 - (y + height / 2),
        }),
      ),
    );
  const travel = (from: number, lifted: number) =>
    progress.interpolate({
      inputRange: [0, 0.15, 0.6, 1],
      outputRange: [from, lifted, 0, 0],
      easing: Easing.inOut(Easing.ease),
    });

  return (
    <View
      accessibilityElementsHidden
      collapsable={false}
      importantForAccessibility="no-hide-descendants"
      onLayout={measureStart}
      pointerEvents="none"
      ref={ref}
      style={guideStyles.anchor}
      testID="negri-guide-card"
    >
      <Animated.View
        style={{
          opacity: progress.interpolate({
            inputRange: [0, 0.15, 0.8, 0.95, 1],
            outputRange: [0, 1, 1, 0, 0],
          }),
          transform: [
            { translateX: travel(from?.x ?? 0, from?.x ?? 0) },
            { translateY: travel(from?.y ?? 0, (from?.y ?? 0) - 16) },
            {
              scale: progress.interpolate({
                inputRange: [0, 0.15, 0.6, 1],
                outputRange: [1.5, 1.5, 1, 1],
              }),
            },
          ],
        }}
      >
        <MiniCard card="" faceDown size="large" />
      </Animated.View>
    </View>
  );
}

const guideStyles = StyleSheet.create({
  // The frame's dashed border sits inside its box, so the card covers it.
  anchor: {
    position: 'absolute',
    top: -2,
    left: -2,
    ...MINI_CARD_DIMENSIONS.large,
  },
});

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  // Over the field beside the frame, so nothing moves when it goes away.
  guide: {
    position: 'absolute',
    left: '100%',
    top: 8,
    width: 190,
    marginLeft: 8,
    alignItems: 'flex-start',
  },
  text: {
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: colors.panelStrong,
    color: colors.text,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '700',
  },
}));
