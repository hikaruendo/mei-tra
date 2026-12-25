import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ChoiceArt, ChoiceField } from './ChoiceArt';
import { CardBackFrame, ClothBand } from './Motifs';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useTextScale } from '@/context/FontSizeContext';
import { t } from '@/i18n';
import { ThemeContext, themedStyles, themes } from '@/theme/themed';

interface StartChoiceProps {
  visible: boolean;
  onPlay: () => void;
  onTutorial: () => void;
  onClose: () => void;
}

/** After Start: a band across the dimmed home with two plates, a match or the tutorial. */
export function StartChoice({ visible, onPlay, onTutorial, onClose }: StartChoiceProps) {
  const styles = useStyles();
  // Larger text puts the choices one above the other instead of breaking a word.
  const minWidth = 120 * useTextScale();
  const choices = [
    { key: 'play', onPress: onPlay },
    { key: 'tutorial', onPress: onTutorial },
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
              {choices.map(({ key, onPress }) => (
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
                        <ChoiceField kind={key} />
                        <ChoiceArt kind={key} />
                        {/* The plates are dark in both themes, so their frame is too. */}
                        <ThemeContext.Provider value={themes.dark}>
                          <CardBackFrame />
                        </ThemeContext.Provider>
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

const useStyles = themedStyles(({ colors, palette }) => StyleSheet.create({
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
    gap: 8,
    padding: 6,
    paddingBottom: 16,
    borderWidth: 1.5,
    borderColor: palette.brass.base,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: palette.surface.raised2,
    boxShadow: '0 2px 5px rgba(0, 0, 0, 0.35)',
  },
  lifted: { transform: [{ translateY: -4 }] },
  label: { color: palette.text.onCloth, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  description: { color: palette.text.secondary, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  close: { alignSelf: 'flex-end' },
}));
