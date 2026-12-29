import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { themedStyles, useTheme } from '@/theme/themed';

/** Points the bid winner at the empty Negri frame on its right. */
export function NegriGuide({ reducedMotion }: { reducedMotion: boolean | null }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const nudge = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Null until the setting has been read, so the arrow waits rather than
    // moving for someone who turned motion off.
    if (reducedMotion !== false) return;
    const step = (toValue: number) =>
      Animated.timing(nudge, {
        toValue,
        duration: 450,
        easing: Easing.inOut(Easing.ease),
        // JS driver for the reason given in TurnClock.
        useNativeDriver: false,
      });
    const loop = Animated.loop(Animated.sequence([step(1), step(0)]));
    loop.start();
    return () => loop.stop();
  }, [nudge, reducedMotion]);

  const translateX = nudge.interpolate({
    inputRange: [0, 1],
    outputRange: [-3, 3],
  });

  return (
    <View accessibilityLiveRegion="polite" style={styles.row} testID="negri-guide">
      <Text numberOfLines={2} style={styles.text}>
        {t('board.negriGuide')}
      </Text>
      <Animated.View style={{ transform: [{ translateX }] }}>
        <Svg fill="none" height={22} viewBox="0 0 24 24" width={22}>
          <Path
            d="M4 12h15M13 6l6 6-6 6"
            stroke={colors.gold}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={3}
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  text: {
    flexShrink: 1,
    color: colors.text,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '700',
  },
}));
