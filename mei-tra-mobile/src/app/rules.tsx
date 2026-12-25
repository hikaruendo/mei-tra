import { useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';

import { MenuGate } from '@/components/menu/MenuGate';
import { ModeDifference } from '@/components/menu/ModeDifference';
import { ValueRow } from '@/components/menu/ValueRow';
import { DefaultVictoryPointsSettings } from '@/components/settings/DefaultVictoryPointsSettings';
import {
  SettingsCard,
  SettingsLinkRow,
  SettingsScaffold,
} from '@/components/settings/SettingsScaffold';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

export default function RulesScreen() {
  const styles = useStyles();
  const router = useRouter();
  return (
    <MenuGate>
      {(_user, goHome) => (
        <SettingsScaffold onBack={goHome} title={t('menu.items.rules')}>
          <DefaultVictoryPointsSettings />
          <SettingsCard title={t('menu.ruleBasics')}>
            <ValueRow label={t('menu.rulePlayers')} value={t('menu.rulePlayersValue')} />
            <Text style={styles.note}>{t('menu.rulePerRoom')}</Text>
            <SettingsLinkRow
              description={t('settings.rulesHint')}
              label={t('settings.rules')}
              onPress={() => router.push('/settings/docs')}
            />
          </SettingsCard>
          <ModeDifference />
        </SettingsScaffold>
      )}
    </MenuGate>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  note: { color: palette.text.secondary, fontSize: 13, lineHeight: 19 },
}));
