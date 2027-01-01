import { groupPlayerTitles, type PlayerTitleDto, type PlayerTitleKey } from '@meitra/contracts/titles';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { TitleIcon } from './TitleIcon';
import { SettingsCard } from '@/components/settings/SettingsScaffold';
import { Text } from '@/components/ui/Text';
import { usePlayerTitles } from '@/hooks/usePlayerTitles';
import { getLocale, t } from '@/i18n';
import { themedStyles, useTheme } from '@/theme/themed';

const grouped = (value: number) => String(value).replace(/\B(?=(\d{3})+$)/g, ',');

function progressText({ measure, target, progress, earned }: PlayerTitleDto, worn: boolean): string {
  if (worn) return t('titles.worn');
  if (earned) return t('titles.earned');
  return t(`titles.remaining.${measure}`, { count: grouped(target - progress) });
}

/** 自分の称号の一覧。取ったものを押すと付け外しできる。 */
export function PlayerTitlesCard() {
  const { palette } = useTheme();
  const styles = useStyles();
  const { titles, loading, failed, saving, wearFailed, wear, markSeen } = usePlayerTitles('records');
  const fresh = titles?.titles.filter((title) => title.isNew).map(({ key }) => key).join(',') ?? '';

  // 一覧で見た称号を、次の対局の終わりにもう一度知らせない。
  useEffect(() => {
    if (fresh) void markSeen(fresh.split(',') as PlayerTitleKey[]);
  }, [fresh, markSeen]);

  // 称号を止めているサーバーでは、見出しも出さない。
  if (!loading && !failed && !titles) return null;

  return (
    <SettingsCard description={t('titles.hint')} title={t('titles.title')}>
      {loading ? <ActivityIndicator accessibilityLabel={t('titles.loading')} color={palette.accent.base} /> : null}
      {failed ? <Text accessibilityRole="alert" style={styles.note}>{t('titles.error')}</Text> : null}
      {wearFailed ? <Text accessibilityRole="alert" style={styles.note}>{t('titles.wearFailed')}</Text> : null}
      {titles ? groupPlayerTitles(titles.titles).map(({ group, titles: items }) => (
        <View key={group} style={styles.group} testID={`titles-${group}`}>
          <Text accessibilityRole="header" style={styles.groupHeading}>{t(`titles.groups.${group}`)}</Text>
          <View style={styles.grid}>
            {items.map((title) => {
              const name = title.name[getLocale()];
              const worn = titles.worn === title.key;
              const condition = t(`titles.conditions.${title.measure}`, { target: grouped(title.target) });
              const progress = progressText(title, worn);
              return (
                <Pressable
                  key={title.key}
                  accessibilityHint={title.earned
                    ? t(worn ? 'titles.takeOffLabel' : 'titles.wearLabel', { title: name })
                    : undefined}
                  accessibilityLabel={`${name}\n${condition}\n${progress}`}
                  accessibilityRole={title.earned ? 'button' : 'text'}
                  accessibilityState={title.earned ? { selected: worn, disabled: saving } : undefined}
                  disabled={!title.earned || saving}
                  onPress={() => { void wear(worn ? null : title.key); }}
                  style={({ pressed }) => [styles.item, worn && styles.wornItem, pressed && styles.pressed]}
                  testID={`title-${title.key}`}
                >
                  <TitleIcon plain={!title.earned} size={64} title={title.key} />
                  <Text style={styles.name}>{name}</Text>
                  <Text style={styles.condition}>{condition}</Text>
                  <Text style={[styles.progress, worn && styles.wornText]}>{progress}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )) : null}
    </SettingsCard>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  note: { color: palette.text.secondary, fontSize: 13, lineHeight: 21 },
  group: { gap: 8 },
  groupHeading: { marginTop: 4, color: palette.text.primary, fontSize: 15, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  item: {
    flexBasis: '46%',
    flexGrow: 1,
    // 奇数個の組でも、最後の1つを横いっぱいに広げない。
    maxWidth: '49%',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    borderRadius: 12,
    backgroundColor: palette.surface.raised2,
  },
  wornItem: { borderColor: palette.accent.base, backgroundColor: palette.accent.subtle },
  pressed: { opacity: 0.8 },
  name: { color: palette.text.primary, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  condition: { color: palette.text.secondary, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  progress: { marginTop: 'auto', color: palette.text.primary, fontSize: 13, textAlign: 'center' },
  wornText: { color: palette.accent.text, fontWeight: '700' },
}));
