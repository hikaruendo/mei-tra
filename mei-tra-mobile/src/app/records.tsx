import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { PlayerTitlesCard } from '@/components/titles/PlayerTitlesCard';
import { MenuGate } from '@/components/menu/MenuGate';
import { ModeRecords } from '@/components/menu/ModeRecords';
import { PlayerPlate } from '@/components/menu/PlayerPlate';
import { ValueRow } from '@/components/menu/ValueRow';
import {
  SettingsCard,
  SettingsLinkRow,
  SettingsScaffold,
} from '@/components/settings/SettingsScaffold';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/context/AuthContext';
import { usePublicPlayerProfile } from '@/hooks/usePublicPlayerProfile';
import { t } from '@/i18n';
import { displayNameOf } from '@/lib/display-name';
import { themedStyles, useTheme } from '@/theme/themed';
import type { MobileAuthUser } from '@/types/auth';

export default function RecordsScreen() {
  return <MenuGate>{(user, goHome) => <Records goHome={goHome} user={user} />}</MenuGate>;
}

function Records({ user, goHome }: { user: MobileAuthUser; goHome: () => void }) {
  const styles = useStyles();
  const router = useRouter();
  const { refreshProfile } = useAuth();
  useFocusEffect(useCallback(() => {
    void refreshProfile().catch(() => undefined);
  }, [refreshProfile]));
  const { profile } = user;

  return (
    <SettingsScaffold
      header={
        <PlayerPlate
          name={displayNameOf(user)}
          note={profile
            ? t('leaderboard.record', { wins: profile.gamesWon, games: profile.gamesPlayed })
            : undefined}
          uri={profile?.avatarUrl}
        />
      }
      onBack={goHome}
      title={t('menu.records')}
    >
      <SettingsCard title={t('settings.cumulativeTitle')}>
        {profile ? (
          <>
            {([
              ['gamesPlayed', profile.gamesPlayed],
              ['wins', profile.gamesWon],
              ['winRate', `${profile.gamesPlayed ? (profile.gamesWon / profile.gamesPlayed * 100).toFixed(1) : '0.0'}%`],
              ['totalScore', profile.totalScore],
            ] as const).map(([key, value]) => (
              <ValueRow
                key={key}
                label={t(`settings.${key}`)}
                testID={`profile-stat-${key}`}
                value={value}
              />
            ))}
            <Text style={styles.note}>{t('settings.cumulativeExplanation')}</Text>
          </>
        ) : (
          <Text style={styles.note}>{t('settings.cumulativeUnavailable')}</Text>
        )}
        <SettingsLinkRow
          description={t('settings.historyMenuHint')}
          label={t('settings.gameHistory')}
          onPress={() => router.push('/game-history')}
        />
      </SettingsCard>
      {user.isAnonymous ? null : <PlayerTitlesCard />}
      {/* Guests have no public profile to read these from. */}
      {user.isAnonymous ? null : <HumanMatchRecords userId={user.id} />}
    </SettingsScaffold>
  );
}

function HumanMatchRecords({ userId }: { userId: string }) {
  const { palette } = useTheme();
  const styles = useStyles();
  const { getAccessToken } = useAuth();
  const { profile, loading, error } = usePublicPlayerProfile(userId, userId, getAccessToken);
  return (
    <>
      <SettingsCard description={t('publicProfile.hint')} title={t('publicProfile.recordTitle')}>
        {loading ? (
          <ActivityIndicator
            accessibilityLabel={t('publicProfile.loading')}
            color={palette.accent.base}
          />
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={styles.note}>{t(`publicProfile.${error}`)}</Text>
        ) : null}
      </SettingsCard>
      {profile ? <ModeRecords records={profile.records} /> : null}
    </>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  note: { color: palette.text.secondary, fontSize: 13, lineHeight: 21 },
}));
