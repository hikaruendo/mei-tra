import type { PlayerTitleKey } from '@meitra/contracts/titles';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { TitleIcon } from './TitleIcon';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import type { PlayerTitlesState } from '@/hooks/usePlayerTitles';
import { getLocale, t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

/** この対局で取った称号を、結果の画面で知らせる。画面に出した時点で知らせ済みにする。 */
export function NewTitles({ state }: { state: PlayerTitlesState }) {
  const styles = useStyles();
  const { titles, saving, wearFailed, wear, markSeen } = state;
  const fresh = titles?.titles.filter((title) => title.isNew) ?? [];
  const shown = fresh.map(({ key }) => key).join(',');

  useEffect(() => {
    if (shown) void markSeen(shown.split(',') as PlayerTitleKey[]);
  }, [shown, markSeen]);

  if (!titles || fresh.length === 0) return null;
  return (
    <View style={styles.box} testID="new-titles">
      <Text accessibilityLiveRegion="polite" style={styles.heading}>{t('titles.received')}</Text>
      <View style={styles.list}>
        {fresh.map(({ key, name: names }) => {
          const name = names[getLocale()];
          const worn = titles.worn === key;
          return (
            <View key={key} style={styles.item}>
              <TitleIcon size={72} title={key} />
              <Text style={styles.name}>{name}</Text>
              <Button
                accessibilityLabel={t(worn ? 'titles.takeOffLabel' : 'titles.wearLabel', { title: name })}
                disabled={saving}
                onPress={() => { void wear(worn ? null : key); }}
                testID={`wear-${key}`}
                variant="secondary"
              >
                {t(worn ? 'titles.worn' : 'titles.wear')}
              </Button>
            </View>
          );
        })}
      </View>
      {wearFailed ? <Text accessibilityRole="alert" style={styles.failed}>{t('titles.wearFailed')}</Text> : null}
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  box: {
    gap: 10,
    marginBottom: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: 20,
    backgroundColor: colors.goldSubtle,
  },
  heading: { color: colors.text, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  list: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16 },
  item: { alignItems: 'center', gap: 6 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  failed: { color: colors.textMuted, textAlign: 'center' },
}));
