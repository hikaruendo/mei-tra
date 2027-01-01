import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { PlayerTitlesCard } from '@/components/titles/PlayerTitlesCard';
import { ModeRecords } from '@/components/menu/ModeRecords';
import { ValueRow } from '@/components/menu/ValueRow';
import {
  SettingsCard,
  SettingsLinkRow,
} from '@/components/settings/SettingsScaffold';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/context/AuthContext';
import type { PlayerTitlesState } from '@/hooks/usePlayerTitles';
import { usePublicPlayerProfile } from '@/hooks/usePublicPlayerProfile';
import { t } from '@/i18n';
import { themedStyles, useTheme } from '@/theme/themed';
import type { MobileAuthUser } from '@/types/auth';

/** 累計戦績、対局履歴、称号、対人戦の戦績。プロフィールの画面で、名前とアイコンの編集の下に並べる。 */
export function ProfileRecords({ user, titles }: { user: MobileAuthUser; titles: PlayerTitlesState }) {
  const styles = useStyles();
  const router = useRouter();
  const { refreshProfile } = useAuth();
  useFocusEffect(useCallback(() => {
    void refreshProfile().catch(() => undefined);
  }, [refreshProfile]));
  const { profile } = user;

  return (
    <>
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
      {user.isAnonymous ? null : <PlayerTitlesCard state={titles} />}
      {/* Guests have no public profile to read these from. */}
      {user.isAnonymous ? null : <HumanMatchRecords userId={user.id} />}
    </>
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
