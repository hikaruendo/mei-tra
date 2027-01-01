import { groupPlayerTitles, type PlayerTitleDto, type PlayerTitleKey } from '@meitra/contracts/titles';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { TitleIcon } from './TitleIcon';
import { Text } from '@/components/ui/Text';
import type { PlayerTitlesState } from '@/hooks/usePlayerTitles';
import { getLocale, t } from '@/i18n';
import { themedStyles, useTheme } from '@/theme/themed';

const grouped = (value: number) => String(value).replace(/\B(?=(\d{3})+$)/g, ',');

function progressText({ measure, target, progress, earned }: PlayerTitleDto, worn: boolean): string {
  if (worn) return t('titles.worn');
  if (earned) return t('titles.earned');
  return t(`titles.remaining.${measure}`, { count: grouped(target - progress) });
}

/** 自分の称号の一覧。取ったものを押すと付け外しできる。名前とアイコンの編集に並べる。 */
export function PlayerTitlesSection({ state }: { state: PlayerTitlesState }) {
  const { palette } = useTheme();
  const styles = useStyles();
  const { titles, loading, failed, saving, wearFailed, wear, markSeen } = state;
  // 一覧は画面より長いので、失敗は押した称号の組で知らせる。
  const [pressedGroup, setPressedGroup] = useState<string | null>(null);
  const fresh = titles?.titles.filter((title) => title.isNew).map(({ key }) => key).join(',') ?? '';

  // 一覧で見た称号を、次の対局の終わりにもう一度知らせない。
  useEffect(() => {
    if (fresh) void markSeen(fresh.split(',') as PlayerTitleKey[]);
  }, [fresh, markSeen]);

  // 称号を止めているサーバーでは、見出しも出さない。
  if (!loading && !failed && !titles) return null;

  return (
    <View style={styles.section} testID="player-titles">
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>{t('titles.title')}</Text>
        <Text style={styles.note}>{t('titles.hint')}</Text>
      </View>
      {loading ? <ActivityIndicator accessibilityLabel={t('titles.loading')} color={palette.accent.base} /> : null}
      {failed ? <Text accessibilityRole="alert" style={styles.note}>{t('titles.error')}</Text> : null}
      {titles ? groupPlayerTitles(titles.titles).map(({ group, titles: items }) => (
        <View key={group} style={styles.group} testID={`titles-${group}`}>
          <Text accessibilityRole="header" style={styles.groupHeading}>{t(`titles.groups.${group}`)}</Text>
          {wearFailed && pressedGroup === group ? (
            <Text accessibilityRole="alert" style={styles.failed}>{t('titles.wearFailed')}</Text>
          ) : null}
          <View style={styles.grid}>
            {items.map((title) => {
              const name = title.name[getLocale()];
              const worn = titles.worn === title.key;
              const condition = t(`titles.conditions.${title.measure}`, { target: grouped(title.target) });
              const progress = progressText(title, worn);
              const body = (
                <>
                  <TitleIcon plain={!title.earned} size={64} title={title.key} />
                  <Text style={styles.name}>{name}</Text>
                  <Text style={styles.condition}>{condition}</Text>
                  <Text style={[styles.progress, worn && styles.wornText]}>{progress}</Text>
                </>
              );
              const shared = {
                accessibilityLabel: `${name}\n${condition}\n${progress}`,
                testID: `title-${title.key}`,
              };
              return title.earned ? (
                <Pressable
                  {...shared}
                  key={title.key}
                  accessibilityHint={t(worn ? 'titles.takeOffLabel' : 'titles.wearLabel', { title: name })}
                  accessibilityRole="button"
                  accessibilityState={{ selected: worn, disabled: saving }}
                  disabled={saving}
                  onPress={() => {
                    setPressedGroup(group);
                    void wear(worn ? null : title.key);
                  }}
                  style={({ pressed }) => [styles.item, worn && styles.wornItem, pressed && styles.pressed]}
                >
                  {body}
                </Pressable>
              ) : (
                <View {...shared} key={title.key} accessible style={styles.item}>{body}</View>
              );
            })}
          </View>
        </View>
      )) : null}
    </View>
  );
}

const useStyles = themedStyles(({ colors, palette }) => StyleSheet.create({
  section: { gap: 12 },
  heading: { gap: 4 },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  failed: { color: colors.dangerText, fontSize: 14, lineHeight: 20 },
  note: { color: palette.text.secondary, fontSize: 13, lineHeight: 21 },
  group: { gap: 8 },
  groupHeading: { marginTop: 4, color: palette.text.secondary, fontSize: 13, fontWeight: '700' },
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
