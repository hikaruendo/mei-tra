import type { ComPersonalityName } from '@meitra/contracts/game';
import type { ComPersonalityChoices } from '@meitra/contracts/room';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { SettingsLinkRow } from '@/components/settings/SettingsScaffold';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

interface ComPersonalityPickerProps {
  /** The personalities the server lets a host choose. */
  offered: ComPersonalityName[];
  choices: ComPersonalityChoices;
  onChange: (choices: ComPersonalityChoices) => void;
}

const nameOf = (choice: ComPersonalityName | null) =>
  choice ? t(`comPersonality.${choice}.name`) : t('rooms.comPersonalityAuto');
const descriptionOf = (choice: ComPersonalityName | null) =>
  choice ? t(`comPersonality.${choice}.description`) : t('rooms.comPersonalityAutoDescription');

/** 部屋を作る人が、COM 1〜3の性格を1人ずつ選ぶ欄。 */
export function ComPersonalityPicker({ offered, choices, onChange }: ComPersonalityPickerProps) {
  const styles = useStyles();
  const [openCom, setOpenCom] = useState<number | null>(null);
  const close = () => setOpenCom(null);

  return (
    <View style={styles.picker}>
      <Text style={styles.heading}>{t('rooms.comPersonality')}</Text>
      {choices.map((choice, index) => (
        <SettingsLinkRow
          key={index}
          accessibilityLabel={`COM ${index + 1}: ${nameOf(choice)}`}
          badge={<Text style={styles.current}>{nameOf(choice)}</Text>}
          description={descriptionOf(choice)}
          label={`COM ${index + 1}`}
          onPress={() => setOpenCom(index)}
        />
      ))}
      <ModalSheet
        closeLabel={t('waiting.close')}
        onClose={close}
        testID="com-personality-sheet"
        title={`COM ${(openCom ?? 0) + 1}`}
        visible={openCom !== null}
      >
        <ScrollView
          accessibilityLabel={t('rooms.comPersonality')}
          accessibilityRole="radiogroup"
          contentContainerStyle={styles.options}
        >
          {[null, ...offered].map((option) => {
            const checked = openCom !== null && choices[openCom] === option;
            return (
              <Pressable
                key={option ?? 'auto'}
                accessibilityLabel={`${nameOf(option)} ${descriptionOf(option)}`}
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                aria-checked={checked}
                onPress={() => {
                  onChange(choices.map((current, i) => (i === openCom ? option : current)));
                  close();
                }}
                style={({ pressed }) => [styles.option, checked && styles.selected, pressed && styles.pressed]}
                testID={`com-personality-${option ?? 'auto'}`}
              >
                <Text style={styles.optionName}>{nameOf(option)}</Text>
                <Text style={styles.optionDescription}>{descriptionOf(option)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </ModalSheet>
    </View>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  picker: { gap: 8 },
  heading: { color: palette.text.primary, fontSize: 16 },
  current: { color: palette.accent.text, fontSize: 15, fontWeight: '700' },
  options: { gap: 10, padding: 16 },
  option: {
    minHeight: 60,
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 2,
    borderColor: palette.border.hairline,
    borderRadius: 12,
    backgroundColor: palette.surface.raised2,
  },
  selected: { borderColor: palette.accent.base },
  pressed: { opacity: 0.72 },
  optionName: { color: palette.text.primary, fontSize: 16, fontWeight: '700' },
  optionDescription: { color: palette.text.secondary, fontSize: 13, lineHeight: 18 },
}));
