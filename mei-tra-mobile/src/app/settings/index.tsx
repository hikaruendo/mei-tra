import { Text } from '@/components/ui/Text';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import {
  SettingsCard,
  SettingsLinkRow,
  SettingsScaffold,
} from '@/components/settings/SettingsScaffold';
import { SupportAdminLink } from '@/components/support/SupportAdminLink';
import { Button } from '@/components/ui/Button';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/context/AuthContext';
import { useGame } from '@/context/GameContext';
import { useLocale } from '@/context/LocaleContext';
import { t } from '@/i18n';
import { colors } from '@/theme/colors';

export default function SettingsScreen() {
  useLocale();
  const router = useRouter();
  const { user, loading, refreshProfile } = useAuth();
  const userId = user?.id;
  useFocusEffect(useCallback(() => {
    if (userId) void refreshProfile().catch(() => undefined);
  }, [userId, refreshProfile]));
  const { connectionStatus, refreshRooms } = useGame();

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

  const displayName =
    user.profile?.displayName ||
    user.profile?.username ||
    user.email?.split('@')[0] ||
    'Player';

  return (
    <SettingsScaffold
      onBack={() => router.replace('/rooms')}
      title={t('settings.profile')}
    >
      {connectionStatus !== 'connected' ? (
        <ConnectionBanner status={connectionStatus} onRetry={refreshRooms} />
      ) : null}

      <SettingsCard>
        <View style={styles.profileSummary}>
          {user.profile?.avatarUrl ? (
            <Image
              source={{ uri: user.profile.avatarUrl }}
              style={styles.avatar}
            />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarInitial}>
                {displayName.charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={styles.profileCopy}>
            <Text numberOfLines={2} style={styles.name}>
              {displayName}
            </Text>
            <Text numberOfLines={1} style={styles.email}>
              {user.isAnonymous
                ? t('settings.guestAccount')
                : user.email ?? t('settings.noEmail')}
            </Text>
          </View>
        </View>
        <Button onPress={() => router.push('/settings/profile')} variant="secondary">
          {t('settings.editProfile')}
        </Button>
        {user.isAnonymous ? (
          <Button onPress={() => router.push('/upgrade-account')}>
            {t('settings.upgradeCta')}
          </Button>
        ) : null}
      </SettingsCard>

      <SettingsCard title={t('settings.cumulativeTitle')}>
        {user.profile ? <>
          <View style={styles.statsGrid}>
            {([
              ['gamesPlayed', String(user.profile.gamesPlayed)],
              ['wins', String(user.profile.gamesWon)],
              ['winRate', `${user.profile.gamesPlayed ? (user.profile.gamesWon / user.profile.gamesPlayed * 100).toFixed(1) : '0.0'}%`],
              ['totalScore', String(user.profile.totalScore)],
            ] as const).map(([key, value]) => <View key={key} style={styles.statCard} testID={`profile-stat-${key}`} accessible accessibilityLabel={`${t(`settings.${key}`)}: ${value}`}>
              <Text style={styles.statValue}>{value}</Text>
              <Text style={styles.statLabel}>{t(`settings.${key}`)}</Text>
            </View>)}
          </View>
          <Text style={styles.statsExplanation}>{t('settings.cumulativeExplanation')}</Text>
        </> : <Text style={styles.statsExplanation}>{t('settings.cumulativeUnavailable')}</Text>}
      </SettingsCard>

      <SettingsCard title={t('settings.settingsAndSupport')}>
        <SettingsLinkRow
          description={t('settings.historyMenuHint')}
          label={t('settings.gameHistory')}
          onPress={() => router.push('/game-history')}
        />
        <SettingsLinkRow
          description={t('settings.leaderboardHint')}
          label={t('leaderboard.title')}
          onPress={() => router.push('/leaderboard')}
        />
        <SettingsLinkRow
          description={t('settings.preferencesHint')}
          label={t('settings.preferences')}
          onPress={() => router.push('/settings/preferences')}
        />
        <SettingsLinkRow
          label={t('settings.language')}
          onPress={() => router.push('/settings/language')}
        />
        <SettingsLinkRow
          description={t('settings.helpHint')}
          label={t('settings.help')}
          onPress={() => router.push('/settings/help')}
        />
        <SettingsLinkRow
          description={t('settings.accountManagementHint')}
          label={t('settings.accountManagement')}
          onPress={() => router.push('/settings/account')}
        />
        <SupportAdminLink />
      </SettingsCard>
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  statCard: { flexBasis: '45%', flexGrow: 1, minWidth: 0, alignItems: 'center', padding: 14, gap: 6, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.panelStrong },
  statValue: { color: colors.text, fontSize: 26, fontWeight: '800' },
  statLabel: { color: colors.textMuted, fontSize: 14, textAlign: 'center' },
  statsExplanation: { color: colors.textMuted, fontSize: 13, lineHeight: 21 },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loading: {
    color: colors.textMuted,
    fontSize: 16,
  },
  profileSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    borderColor: colors.gold,
  },
  avatarPlaceholder: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 36,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.panelStrong,
  },
  avatarInitial: {
    color: colors.gold,
    fontSize: 28,
    fontWeight: '800',
  },
  profileCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  name: {
    color: colors.text,
    fontSize: 23,
    fontWeight: '800',
  },
  email: {
    color: colors.textMuted,
    fontSize: 14,
  },
});
