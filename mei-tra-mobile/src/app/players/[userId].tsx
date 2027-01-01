import { Text } from '@/components/ui/Text';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { isKnownPlayerTitle } from '@meitra/contracts/titles';
import { TitleSticker } from '@/components/titles/TitleSticker';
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
  // 称号を止めているサーバーは wornTitle を返さない。null は、付けていない人。
  const titled = profile?.wornTitle === null || isKnownPlayerTitle(profile?.wornTitle);
  if (!authLoading && !user) return <Redirect href="/sign-in" />;
  return <SettingsScaffold title={t('publicProfile.title')} onBack={() => router.canGoBack() ? router.back() : router.replace('/leaderboard')}>
    {loading || authLoading ? <ActivityIndicator color={colors.gold} accessibilityLabel={t('publicProfile.loading')} />
      : error || !profile ? <Text accessibilityRole="alert" style={styles.message}>{t(`publicProfile.${error ?? 'error'}`)}</Text>
      : <>
        <SettingsCard>
          <PlayerPlate
            enlargeable
            name={profile.displayName}
            sticker={titled ? <TitleSticker title={profile.wornTitle ?? null} /> : null}
            uri={profile.avatarUrl}
          />
        </SettingsCard>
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
