import { Text } from '@/components/ui/Text';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { isKnownPlayerTitle } from '@meitra/contracts/titles';
import { OwnedTitles } from '@/components/titles/OwnedTitles';
import { WornTitle } from '@/components/titles/WornTitle';
import { ModeRecords } from '@/components/menu/ModeRecords';
import { PlayerPlate } from '@/components/menu/PlayerPlate';
import { SettingsCard, SettingsScaffold } from '@/components/settings/SettingsScaffold';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/context/LocaleContext';
import { usePublicPlayerProfile } from '@/hooks/usePublicPlayerProfile';
import { t } from '@/i18n';
import { themedStyles, useTheme } from '@/theme/themed';

export default function PublicPlayerProfileScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  useLocale();
  const router = useRouter();
  const params = useLocalSearchParams<{ userId?: string | string[] }>();
  const userId = (Array.isArray(params.userId) ? params.userId[0] : params.userId) ?? '';
  const { user, loading: authLoading, getAccessToken } = useAuth();
  const { profile, loading, error } = usePublicPlayerProfile(userId, user?.id, getAccessToken);
  if (!authLoading && !user) return <Redirect href="/sign-in" />;
  return <SettingsScaffold title={t('publicProfile.title')} onBack={() => router.canGoBack() ? router.back() : router.replace('/leaderboard')}>
    {loading || authLoading ? <ActivityIndicator color={colors.gold} accessibilityLabel={t('publicProfile.loading')} />
      : error || !profile ? <Text accessibilityRole="alert" style={styles.message}>{t(`publicProfile.${error ?? 'error'}`)}</Text>
      : <>
        <SettingsCard>
          <PlayerPlate enlargeable name={profile.displayName} uri={profile.avatarUrl}>
            {isKnownPlayerTitle(profile.wornTitle) ? <WornTitle align="left" fontSize={13} title={profile.wornTitle} /> : null}
          </PlayerPlate>
        </SettingsCard>
        <OwnedTitles titles={(profile.titles ?? []).filter(isKnownPlayerTitle)} />
        <Text accessibilityRole="header" style={styles.title}>{t('publicProfile.recordTitle')}</Text>
        <Text style={styles.message}>{t('publicProfile.hint')}</Text>
        <Text style={styles.message}>{t('publicProfile.calculation')}</Text>
        <ModeRecords records={profile.records} />
      </>}
  </SettingsScaffold>;
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  message: { color: colors.textMuted, fontSize: 15, lineHeight: 22 },
}));
