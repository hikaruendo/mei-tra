import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  useWindowDimensions,
  type ViewInstance,
} from 'react-native';

import { MiniCard } from '@/components/game/MiniCard';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { MINI_CARD_DIMENSIONS } from '@/theme/cards';
import { themedStyles } from '@/theme/themed';

/** Tells the bid winner what the empty Negri frame on its right is for. */
export function NegriGuide() {
  const styles = useStyles();
  return (
    <Text
      accessibilityLiveRegion="polite"
      numberOfLines={2}
      style={styles.text}
      testID="negri-guide"
    >
      {t('board.negriGuide')}
    </Text>
  );
}

/**
 * A face-down card that keeps travelling from the middle of the hand into the
 * Negri frame it is rendered in, to show where the Negri goes.
 */
export function NegriGuideCard({
  handCardHeight,
  reducedMotion,
}: {
  handCardHeight: number;
  reducedMotion: boolean | null;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const ref = useRef<ViewInstance>(null);
  const [fromX, setFromX] = useState<number | null>(null);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Null until the setting has been read, so the card waits rather than
    // moving for someone who turned motion off.
    if (reducedMotion !== false || fromX === null) return;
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
  }, [fromX, progress, reducedMotion]);

  if (reducedMotion !== false) return null;

  // The hand spans the screen right below the row that holds the frame.
  const fromY = (MINI_CARD_DIMENSIONS.large.height + handCardHeight) / 2;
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
      onLayout={() =>
        ref.current?.measureInWindow((x, _y, width) =>
          setFromX(windowWidth / 2 - (x + width / 2)),
        )
      }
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
            { translateX: travel(fromX ?? 0, fromX ?? 0) },
            { translateY: travel(fromY, fromY - 16) },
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
  text: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '700',
    textAlign: 'right',
  },
}));
