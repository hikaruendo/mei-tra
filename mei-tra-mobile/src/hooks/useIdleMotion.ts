import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AccessibilityInfo, type Animated } from 'react-native';

/**
 * Motion that plays by itself while the screen is in front: `move` makes and starts it,
 * `rest` puts things still. The phone's reduced motion setting stops it, also halfway.
 * Pass stable functions.
 */
export function useIdleMotion(move: () => Animated.CompositeAnimation | undefined, rest: () => void) {
  useFocusEffect(useCallback(() => {
    let left = false;
    let motion: Animated.CompositeAnimation | undefined;
    const follow = (reduced: boolean) => {
      if (left) return;
      motion?.stop();
      // A loop that was stopped does not start again, so each start makes its own.
      motion = reduced ? undefined : move();
      if (reduced) rest();
    };
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', follow);
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then(follow);
    return () => {
      left = true;
      subscription.remove();
      motion?.stop();
    };
  }, [move, rest]));
}
