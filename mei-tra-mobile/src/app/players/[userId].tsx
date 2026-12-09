import { Text } from '@/components/ui/Text';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { GAME_MODES } from '@meitra/contracts/room';
import { LEADERBOARD_MODE_LABEL_KEYS } from '@meitra/game-client/leaderboard-standing';
import { SettingsCard, SettingsScaffold } from '@/components/settings/SettingsScaffold';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/context/LocaleContext';
import { usePublicPlayerProfile } from '@/hooks/usePublicPlayerProfile';
import { t } from '@/i18n';
import { colors } from '@/theme/colors';

export default function PublicPlayerProfileScreen() {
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
          <View style={styles.identity}>
            {profile.avatarUrl ? <Image source={{ uri: profile.avatarUrl }} style={styles.avatar} /> : <View style={[styles.avatar, styles.placeholder]}><Text style={styles.initial}>{profile.displayName.charAt(0)}</Text></View>}
            <Text accessibilityRole="header" style={styles.name}>{profile.displayName}</Text>
          </View>
        </SettingsCard>
        <Text accessibilityRole="header" style={styles.title}>{t('publicProfile.recordTitle')}</Text>
        <Text style={styles.message}>{t('publicProfile.hint')}</Text>
        <Text style={styles.message}>{t('publicProfile.calculation')}</Text>
        {GAME_MODES.map((mode) => {
          const record = profile.records[mode];
          const rows = [['matches', record.gamesPlayed], ['wins', record.gamesWon], ['losses', record.gamesLost], ['winRate', record.gamesPlayed ? `${record.winRate.toFixed(1)}%` : '—']] as const;
          return <SettingsCard key={mode} title={t(`leaderboard.${LEADERBOARD_MODE_LABEL_KEYS[mode]}`)}>
            {rows.map(([key, value]) => <View key={key} style={styles.record}><Text style={styles.label}>{t(`publicProfile.${key}`)}</Text><Text style={styles.value}>{value}</Text></View>)}
          </SettingsCard>;
        })}
      </>}
  </SettingsScaffold>;
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  avatar: { width: 72, height: 72, borderRadius: 36 },
  placeholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panelStrong },
  initial: { fontSize: 28, color: colors.text },
  name: { color: colors.text, fontSize: 24, fontWeight: '700', flex: 1 },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  message: { color: colors.textMuted, fontSize: 15, lineHeight: 22 },
  record: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 8 },
  label: { color: colors.textMuted, fontSize: 16 },
  value: { color: colors.text, fontSize: 16, fontWeight: '600' },
});
