import type { PlayerTitleKey } from '@meitra/contracts/titles';
import { Pressable, StyleSheet, View } from 'react-native';

import { TitleIcon } from './TitleIcon';
import { Text } from '@/components/ui/Text';
import type { PlayerTitlesState } from '@/hooks/usePlayerTitles';
import { getLocale, t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

/** 席に付ける称号を、取ったものから1つ選ぶ。名前とアイコンの編集と並べる。 */
export function TitlePicker({ state }: { state: PlayerTitlesState }) {
  const styles = useStyles();
  const { titles, saving, wearFailed, wear } = state;
  // 読み込み中と失敗は、下の称号の一覧が知らせる。
  if (!titles) return null;

  const earned = titles.titles.filter((title) => title.earned);
  const choices: { key: PlayerTitleKey | null; name: string }[] = [
    { key: null, name: t('titles.none') },
    ...earned.map(({ key, name }) => ({ key, name: name[getLocale()] })),
  ];

  return (
    <View style={styles.section} testID="title-picker">
      <Text style={styles.label}>{t('titles.title')}</Text>
      {earned.length === 0 ? <Text style={styles.note}>{t('titles.pickerEmpty')}</Text> : (
        <View accessibilityLabel={t('titles.title')} accessibilityRole="radiogroup" style={styles.choices}>
          {choices.map(({ key, name }) => {
            const checked = titles.worn === key;
            return (
              <Pressable
                key={key ?? 'none'}
                accessibilityLabel={name}
                accessibilityRole="radio"
                accessibilityState={{ checked, disabled: saving }}
                disabled={saving}
                onPress={() => { if (!checked) void wear(key); }}
                style={({ pressed }) => [styles.choice, checked && styles.checked, pressed && styles.pressed]}
                testID={`pick-title-${key ?? 'none'}`}
              >
                {key ? <TitleIcon size={44} title={key} /> : null}
                <Text style={[styles.name, checked && styles.checkedName]}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {wearFailed ? <Text accessibilityRole="alert" style={styles.failed}>{t('titles.wearFailed')}</Text> : null}
    </View>
  );
}

const useStyles = themedStyles(({ colors, palette }) => StyleSheet.create({
  section: { gap: 8 },
  label: { color: colors.text, fontSize: 15, fontWeight: '700' },
  note: { color: palette.text.secondary, fontSize: 13, lineHeight: 21 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    flexBasis: '30%',
    flexGrow: 1,
    minWidth: 92,
    maxWidth: '32%',
    minHeight: 88,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    borderRadius: 12,
    backgroundColor: palette.surface.raised2,
  },
  checked: { borderColor: palette.accent.base, backgroundColor: palette.accent.subtle },
  pressed: { opacity: 0.8 },
  name: { color: palette.text.primary, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  checkedName: { color: palette.accent.text },
  failed: { color: colors.dangerText, fontSize: 14, lineHeight: 20 },
}));
