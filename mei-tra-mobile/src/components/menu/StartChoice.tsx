import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, BackHandler, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ChoiceArt, ChoiceField } from './ChoiceArt';
import { CardBackFrame } from './Motifs';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useTextScale } from '@/context/FontSizeContext';
import { useButtonSound } from '@/hooks/useButtonSound';
import { t } from '@/i18n';
import { ThemeContext, themedStyles, themes } from '@/theme/themed';

/** How far a holding finger may wander, in points: over the whole screen. */
const ANYWHERE = 2000;
/** Quicker than the usual half second, and still longer than most taps. */
const HOLD_DELAY = 200;
const FADE = 150;

interface StartChoiceProps {
  /** False while the doors close over it. */
  active: boolean;
  /** From 0, closed, to 1, open. */
  doors: Animated.Value;
  /** A touch meant for the tassel must not reach the plates before they show. */
  opened: boolean;
  onPlay: () => void;
  onTutorial: () => void;
  onClose: () => void;
}

/**
 * After Start: two plates in the garden behind the doors, a match or the tutorial.
 * Holding a finger anywhere but on a button clears them off the garden until it lifts.
 */
export function StartChoice({ active, doors, opened, onPlay, onTutorial, onClose }: StartChoiceProps) {
  const styles = useStyles();
  const playSound = useButtonSound();
  const title = useRef<ComponentRef<typeof View>>(null);
  // Larger text puts the choices one above the other instead of breaking a word.
  const minWidth = 120 * useTextScale();
  const choices = [
    { key: 'play', onPress: onPlay },
    { key: 'tutorial', onPress: onTutorial },
  ] as const;
  const [viewing, setViewing] = useState(false);
  const shown = useRef(new Animated.Value(1)).current;
  const hold = {
    accessible: false,
    focusable: false,
    delayLongPress: HOLD_DELAY,
    onLongPress: () => setViewing(true),
    onPressOut: () => setViewing(false),
    pressRetentionOffset: ANYWHERE,
  };

  useEffect(() => {
    const fade = Animated.timing(shown, { toValue: viewing ? 0 : 1, duration: FADE, useNativeDriver: true });
    fade.start();
    return () => fade.stop();
  }, [shown, viewing]);

  useEffect(() => {
    if (!active) return undefined;
    // The start button is gone from under the screen reader. The web has no such call.
    if (title.current) AccessibilityInfo.sendAccessibilityEvent?.(title.current, 'focus');
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [active, onClose]);

  return (
    <Animated.View
      accessibilityElementsHidden={!active}
      accessibilityViewIsModal={active}
      aria-hidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
      onAccessibilityEscape={onClose}
      style={[
        StyleSheet.absoluteFill,
        {
          pointerEvents: active && opened ? 'auto' : 'none',
          opacity: doors.interpolate({ inputRange: [0, 0.6, 0.95, 1], outputRange: [0, 0, 1, 1] }),
          transform: [{ translateY: doors.interpolate({ inputRange: [0, 0.6, 1], outputRange: [18, 18, 0] }) }],
        },
      ]}
      testID="start-choice"
    >
      {/* A scroll would take the finger away from the garden. */}
      <ScrollView contentContainerStyle={styles.center} scrollEnabled={!viewing} testID="start-scroll">
        <Pressable {...hold} onPress={onClose} style={StyleSheet.absoluteFill} testID="start-backdrop" />
        {/* Between the buttons a tap does nothing, as it is most likely a miss. */}
        <Pressable {...hold} testID="start-content">
          <Animated.View style={[styles.content, { opacity: shown }]} testID="start-buttons">
            <View accessible accessibilityRole="header" ref={title} style={styles.sign}>
              <Text style={styles.title}>{t('menu.startChoice')}</Text>
            </View>
            <View style={styles.choices}>
              {choices.map(({ key, onPress }) => (
                <Pressable
                  accessibilityHint={t(`menu.${key}Description`)}
                  accessibilityLabel={t(`menu.${key}`)}
                  accessibilityRole="button"
                  key={key}
                  onPress={() => { playSound('forward'); onPress(); }}
                  style={({ pressed }) => [styles.card, { minWidth }, pressed && styles.lifted]}
                  testID={`start-${key}`}
                >
                  <ChoiceField kind={key} />
                  <ChoiceArt kind={key} />
                  {/* The plates are dark in both themes, so their frame is too. */}
                  <ThemeContext.Provider value={themes.dark}>
                    <CardBackFrame />
                  </ThemeContext.Provider>
                  <Text style={styles.label}>{t(`menu.${key}`)}</Text>
                  <Text style={styles.description}>{t(`menu.${key}Description`)}</Text>
                </Pressable>
              ))}
            </View>
            <Button onPress={onClose} sound="back" style={styles.close} testID="start-close" variant="secondary">
              {t('menu.close')}
            </Button>
          </Animated.View>
        </Pressable>
      </ScrollView>
    </Animated.View>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  center: { flexGrow: 1, justifyContent: 'center' },
  content: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: 20,
    paddingHorizontal: 26,
    paddingVertical: 24,
  },
  // Keeps the words readable on the blossom.
  sign: {
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: palette.surface.felt,
  },
  title: { color: palette.text.primary, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: {
    flexGrow: 1,
    flexBasis: 0,
    alignItems: 'center',
    gap: 8,
    paddingTop: 6,
    paddingHorizontal: 3,
    paddingBottom: 20,
    borderWidth: 1.5,
    borderColor: palette.brass.base,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: palette.surface.raised2,
    boxShadow: '0 8px 22px rgba(0, 0, 0, 0.4)',
  },
  lifted: { transform: [{ translateY: -4 }] },
  label: { color: palette.text.onCloth, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  description: { color: palette.text.onCloth, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  close: { alignSelf: 'center', minWidth: 140 },
}));
