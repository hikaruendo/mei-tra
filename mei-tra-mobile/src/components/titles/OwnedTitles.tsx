import type { PlayerTitleLabel } from '@meitra/contracts/titles';
import { StyleSheet, View } from 'react-native';

import { TitleIcon } from './TitleIcon';
import { SettingsCard } from '@/components/settings/SettingsScaffold';
import { Text } from '@/components/ui/Text';
import { getLocale, t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

/** ほかの人のプロフィールに出す、持っている称号。 */
export function OwnedTitles({ titles }: { titles: PlayerTitleLabel[] }) {
  const styles = useStyles();
  if (titles.length === 0) return null;
  return (
    <SettingsCard title={t('titles.title')}>
      <View style={styles.list}>
        {titles.map(({ key, name }) => (
          <View key={key} style={styles.item}>
            <TitleIcon size={56} title={key} />
            <Text style={styles.name}>{name[getLocale()]}</Text>
          </View>
        ))}
      </View>
    </SettingsCard>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  item: { alignItems: 'center', gap: 4, minWidth: 72 },
  name: { color: palette.text.primary, fontSize: 13, fontWeight: '700', textAlign: 'center' },
}));
