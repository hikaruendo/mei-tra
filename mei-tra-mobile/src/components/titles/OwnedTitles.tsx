import type { PlayerTitleKey } from '@meitra/contracts/titles';
import { StyleSheet, View } from 'react-native';

import { TitleIcon } from './TitleIcon';
import { SettingsCard } from '@/components/settings/SettingsScaffold';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

/** ほかの人のプロフィールに出す、持っている称号。 */
export function OwnedTitles({ titles }: { titles: PlayerTitleKey[] }) {
  const styles = useStyles();
  if (titles.length === 0) return null;
  return (
    <SettingsCard title={t('titles.title')}>
      <View style={styles.list}>
        {titles.map((title) => (
          <View key={title} style={styles.item}>
            <TitleIcon size={56} title={title} />
            <Text style={styles.name}>{t(`titles.names.${title}`)}</Text>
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
