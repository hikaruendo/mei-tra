import { Text } from '@/components/ui/Text';
import { Redirect, useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';

import {
  SettingsCard,
  SettingsScaffold,
  SettingsLinkRow,
} from '@/components/settings/SettingsScaffold';
import { CompanyLink } from '@/components/settings/CompanyLink';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/context/LocaleContext';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

export default function HelpSettingsScreen() {
  const styles = useStyles();
  useLocale();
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
      title={t('settings.legal')}
    >
      <SettingsCard>
        <SettingsLinkRow
          label={t('settings.privacyPolicy')}
          onPress={() => router.push('/settings/privacy')}
        />
        <SettingsLinkRow
          label={t('settings.terms')}
          onPress={() => router.push('/settings/terms')}
        />
        <CompanyLink />
      </SettingsCard>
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
