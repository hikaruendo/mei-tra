import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet } from 'react-native';

import { MenuGate } from '@/components/menu/MenuGate';
import { PlayerPlate } from '@/components/menu/PlayerPlate';
import {
  SettingsCard,
  SettingsLinkRow,
  SettingsScaffold,
} from '@/components/settings/SettingsScaffold';
import { SupportAdminLink } from '@/components/support/SupportAdminLink';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/context/AuthContext';
import { t } from '@/i18n';
import { displayNameOf } from '@/lib/display-name';
import { themedStyles } from '@/theme/themed';
import type { MobileAuthUser } from '@/types/auth';

export default function SettingsScreen() {
  return <MenuGate>{(user, goHome) => <Options goHome={goHome} user={user} />}</MenuGate>;
}

function Options({ user, goHome }: { user: MobileAuthUser; goHome: () => void }) {
  const styles = useStyles();
  const router = useRouter();
  const { refreshProfile } = useAuth();
  useFocusEffect(useCallback(() => {
    void refreshProfile().catch(() => undefined);
  }, [refreshProfile]));

  return (
    <SettingsScaffold onBack={goHome} title={t('menu.options')}>
      <SettingsCard>
        <PlayerPlate
          name={displayNameOf(user)}
          note={user.isAnonymous ? t('settings.guestAccount') : user.email ?? t('settings.noEmail')}
          uri={user.profile?.avatarUrl}
        />
        <Button onPress={() => router.push('/settings/profile')} sound="forward" variant="secondary">
          {t('settings.editProfile')}
        </Button>
        {user.isAnonymous ? (
          <>
            <Button onPress={() => router.push('/upgrade-account')} sound="forward">
              {t('settings.upgradeCta')}
            </Button>
            <Text style={styles.hint}>{t('settings.upgradeHint')}</Text>
          </>
        ) : null}
      </SettingsCard>

      <SettingsCard title={t('settings.settingsAndSupport')}>
        <SettingsLinkRow
          description={t('settings.displayAndLanguageHint')}
          label={t('settings.displayAndLanguage')}
          onPress={() => router.push('/settings/display')}
        />
        <SettingsLinkRow
          description={t('settings.effectsAndSoundHint')}
          label={t('settings.effectsAndSound')}
          onPress={() => router.push('/settings/sound')}
        />
        <SettingsLinkRow
          description={t('settings.preferencesHint')}
          label={t('settings.preferences')}
          onPress={() => router.push('/settings/preferences')}
        />
        <SettingsLinkRow
          label={t('settings.legal')}
          onPress={() => router.push('/settings/help')}
        />
        <SettingsLinkRow
          description={t('settings.accountManagementHint')}
          label={t('settings.accountManagement')}
          onPress={() => router.push('/settings/account')}
        />
      </SettingsCard>
      <SupportAdminLink />
    </SettingsScaffold>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  hint: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
}));
