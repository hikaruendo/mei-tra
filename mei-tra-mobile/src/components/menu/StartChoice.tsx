import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ClothBand } from './Motifs';
import { SPADE } from './StartSlider';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useTextScale } from '@/context/FontSizeContext';
import { t } from '@/i18n';
import { colors } from '@/theme/colors';
import { palette } from '@/theme/palette';

const BOOK =
  'M2 4 C5.5 3 9 3.3 11.2 5.2 L11.2 21 C9 19.2 5.5 19 2 20 Z M22 4 C18.5 3 15 3.3 12.8 5.2 L12.8 21 C15 19.2 18.5 19 22 20 Z';

interface StartChoiceProps {
  visible: boolean;
  onPlay: () => void;
  onTutorial: () => void;
  onClose: () => void;
}

/** After Start: a band across the dimmed home with two cards, a match or the tutorial. */
export function StartChoice({ visible, onPlay, onTutorial, onClose }: StartChoiceProps) {
  // Larger text puts the choices one above the other instead of breaking a word.
  const minWidth = 120 * useTextScale();
  const choices = [
    { key: 'play', icon: SPADE, color: palette.card.ink, onPress: onPlay },
    { key: 'tutorial', icon: BOOK, color: palette.card.red, onPress: onTutorial },
  ] as const;

  return (
    <Modal animationType="fade" onRequestClose={onClose} statusBarTranslucent transparent visible={visible}>
      <ScrollView contentContainerStyle={styles.center} style={styles.dim}>
        <Pressable accessible={false} onPress={onClose} style={StyleSheet.absoluteFill} testID="start-backdrop" />
        <View accessibilityViewIsModal style={styles.band}>
          <ClothBand />
          <View style={styles.content}>
            <Text accessibilityRole="header" style={styles.title}>{t('menu.startChoice')}</Text>
            <View style={styles.choices}>
              {choices.map(({ key, icon, color, onPress }) => (
                <Pressable
                  accessibilityHint={t(`menu.${key}Description`)}
                  accessibilityLabel={t(`menu.${key}`)}
                  accessibilityRole="button"
                  key={key}
                  onPress={onPress}
                  style={[styles.choice, { minWidth }]}
                  testID={`start-${key}`}
                >
                  {({ pressed }) => (
                    <>
                      <View style={[styles.card, pressed && styles.lifted]}>
                        <Svg height={56} viewBox="0 0 24 25" width={54}>
                          <Path d={icon} fill={color} />
                        </Svg>
                        <Text style={styles.label}>{t(`menu.${key}`)}</Text>
                      </View>
                      <Text style={styles.description}>{t(`menu.${key}Description`)}</Text>
                    </>
                  )}
                </Pressable>
              ))}
            </View>
            <Button onPress={onClose} style={styles.close} testID="start-close" variant="secondary">
              {t('menu.close')}
            </Button>
          </View>
          <ClothBand />
        </View>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: { flex: 1, backgroundColor: colors.modalOverlay },
  center: { flexGrow: 1, justifyContent: 'center' },
  band: { backgroundColor: palette.surface.raised },
  content: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: 20,
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 16,
  },
  title: { color: palette.text.primary, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  choice: { flexGrow: 1, flexBasis: 0, gap: 12 },
  card: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 4,
    paddingVertical: 28,
    borderRadius: 10,
    backgroundColor: palette.card.face,
    boxShadow: '0 2px 5px rgba(0, 0, 0, 0.35)',
  },
  lifted: { transform: [{ translateY: -4 }] },
  label: { color: palette.card.ink, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  description: { color: palette.text.secondary, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  close: { alignSelf: 'flex-end' },
});
