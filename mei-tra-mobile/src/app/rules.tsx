import { useRouter } from 'expo-router';
import { defaultPointsToWin } from '@meitra/game-client/room-preferences';
import { StyleSheet } from 'react-native';

import { MenuGate } from '@/components/menu/MenuGate';
import { PlannedSetting } from '@/components/menu/SettingToggle';
import { ValueRow } from '@/components/menu/ValueRow';
import { DefaultVictoryPointsSettings } from '@/components/settings/DefaultVictoryPointsSettings';
import {
  SettingsCard,
  SettingsLinkRow,
  SettingsScaffold,
} from '@/components/settings/SettingsScaffold';
import { Text } from '@/components/ui/Text';
import { useGame } from '@/context/GameContext';
import { t } from '@/i18n';
import { palette } from '@/theme/palette';

export default function RuleSettingsScreen() {
  const router = useRouter();
  const { comStrengths } = useGame();
  return (
    <MenuGate>
      {(user, goHome) => (
        <SettingsScaffold onBack={goHome} title={t('menu.ruleSettings')}>
          <SettingsCard title={t('menu.ruleBasics')}>
            <ValueRow label={t('menu.rulePlayers')} value={t('menu.rulePlayersValue')} />
            <ValueRow
              label={t('menu.ruleMode')}
              value={`${t('rooms.createNormal')} / ${t('rooms.createPro')}`}
            />
            {/* The room form offers the choice under the same condition. */}
            {comStrengths.includes('strong') ? (
              <ValueRow
                label={t('menu.ruleCom')}
                value={`${t('rooms.comStrengthNormal')} / ${t('rooms.comStrengthStrong')}`}
              />
            ) : null}
            <ValueRow
              label={t('menu.rulePoints')}
              value={t('menu.rulePointsValue', {
                points: defaultPointsToWin(user.profile?.defaultPointsToWin, user.isAnonymous),
              })}
            />
            <Text style={styles.note}>{t('menu.rulePerRoom')}</Text>
            <SettingsLinkRow
              description={t('settings.rulesHint')}
              label={t('settings.rules')}
              onPress={() => router.push('/settings/docs')}
            />
          </SettingsCard>
          <DefaultVictoryPointsSettings />
          <SettingsCard title={t('menu.planned')}>
            <PlannedSetting label={t('menu.ruleSets')} />
            <PlannedSetting label={t('menu.ruleShare')} />
          </SettingsCard>
        </SettingsScaffold>
      )}
    </MenuGate>
  );
}

const styles = StyleSheet.create({
  note: { color: palette.text.secondary, fontSize: 13, lineHeight: 19 },
});
