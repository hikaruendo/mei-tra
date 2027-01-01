import { Text } from '@/components/ui/Text';
import { Redirect, useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';

import { SettingsScaffold } from '@/components/settings/SettingsScaffold';
import { Screen } from '@/components/ui/Screen';
import { CardDesignSettings } from '@/components/settings/CardDesignSettings';
import { DefaultVictoryPointsSettings } from '@/components/settings/DefaultVictoryPointsSettings';
import { FontSizeSettings } from '@/components/settings/FontSizeSettings';
import { LanguageSettings } from '@/components/settings/LanguageSettings';
import { HandSortSettings } from '@/components/settings/HandSortSettings';
import { useAuth } from '@/context/AuthContext';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

export default function PreferencesSettingsScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { user, loading } = useAuth();

  if (!loading && !user) {
    return <Redirect href="/sign-in" />;
  }

  if (loading || !user) {
    return (
      <Screen contentStyle={styles.center}>
        <Text style={styles.loading}>{t('rooms.loadingAccount')}</Text>
      </Screen>
    );
  }

  return (
    <SettingsScaffold
      onBack={() => router.replace('/settings')}
      title={t('settings.preferences')}
    >
      <DefaultVictoryPointsSettings />
      <LanguageSettings />
      <FontSizeSettings />
      <CardDesignSettings />
      <HandSortSettings />
    </SettingsScaffold>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loading: {
    color: colors.textMuted,
    fontSize: 16,
  },
}));
