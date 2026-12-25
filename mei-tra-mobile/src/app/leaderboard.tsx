import type { LeaderboardResponse } from '@meitra/contracts/leaderboard';
import { GAME_MODES, type GameMode } from '@meitra/contracts/room';
import {
  describeLeaderboardStanding,
  LEADERBOARD_MODE_LABEL_KEYS,
} from '@meitra/game-client/leaderboard-standing';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { MenuAvatar } from '@/components/menu/MenuAvatar';
import { MenuGate } from '@/components/menu/MenuGate';
import { MenuTabs } from '@/components/menu/MenuTabs';
import { SettingsScaffold } from '@/components/settings/SettingsScaffold';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useTextScale } from '@/context/FontSizeContext';
import { useAuth } from '@/context/AuthContext';
import { useLeaderboard } from '@/hooks/useLeaderboard';
import { t } from '@/i18n';
import { themedStyles, useTheme } from '@/theme/themed';
import type { MobileAuthUser } from '@/types/auth';

const PAGE_SIZE = 20;

export default function LeaderboardScreen() {
  return <MenuGate>{(user, goHome) => <Ranking goHome={goHome} user={user} />}</MenuGate>;
}

function Ranking({ user, goHome }: { user: MobileAuthUser; goHome: () => void }) {
  const { palette } = useTheme();
  const styles = useStyles();
  const { getAccessToken } = useAuth();
  const [mode, setMode] = useState<GameMode>('normal');
  const { leaderboard, isLoading, hasError } = useLeaderboard(mode, user.id, getAccessToken);

  return (
    <SettingsScaffold
      onBack={goHome}
      title={t('leaderboard.title')}
    >
      <View style={styles.body}>
        <MenuTabs
          onSelect={setMode}
          selected={mode}
          tabs={GAME_MODES.map((value) => ({
            value,
            label: t(`leaderboard.${LEADERBOARD_MODE_LABEL_KEYS[value]}`),
          }))}
        />
        {isLoading ? (
          <ActivityIndicator
            accessibilityLabel={t('leaderboard.loading')}
            color={palette.accent.strong}
          />
        ) : hasError || !leaderboard ? (
          <Text style={styles.message}>{t('leaderboard.error')}</Text>
        ) : (
          <Standings isGuest={Boolean(user.isAnonymous)} key={mode} leaderboard={leaderboard} />
        )}
      </View>
    </SettingsScaffold>
  );
}

function Standings({ leaderboard, isGuest }: { leaderboard: LeaderboardResponse; isGuest: boolean }) {
  const styles = useStyles();
  const router = useRouter();
  const [shown, setShown] = useState(PAGE_SIZE);
  // The whole row opens the record; on a narrow screen the name needs the room.
  const { width } = useWindowDimensions();
  const showChip = width >= 320 * useTextScale();
  const standing = describeLeaderboardStanding(leaderboard, isGuest);
  const { entries } = leaderboard;

  return (
    <>
      <Text style={styles.standing}>{t(`leaderboard.${standing.key}`, standing.values)}</Text>
      {entries.length === 0 ? <Text style={styles.message}>{t('leaderboard.empty')}</Text> : null}
      {entries.slice(0, shown).map((entry) => (
        <Pressable
          accessibilityLabel={`${entry.rank}. ${entry.displayName}, ${entry.winRate.toFixed(1)}%, ${t('leaderboard.record', { wins: entry.gamesWon, games: entry.gamesPlayed })}`}
          accessibilityHint={t('publicProfile.open', { name: entry.displayName })}
          accessibilityRole="link"
          key={entry.userId}
          onPress={() => router.push({ pathname: '/players/[userId]', params: { userId: entry.userId } })}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <View style={[styles.rank, entry.rank <= 3 && styles.topRank]}>
            <Text style={[styles.rankLabel, entry.rank <= 3 && styles.topRankLabel]}>{entry.rank}</Text>
          </View>
          <MenuAvatar name={entry.displayName} size={44} uri={entry.avatarUrl} />
          <View style={styles.copy}>
            <Text numberOfLines={2} style={styles.name}>{entry.displayName}</Text>
            <View style={styles.result}>
              <Text style={styles.rate}>{entry.winRate.toFixed(1)}%</Text>
              <Text style={styles.record}>
                {t('leaderboard.record', { wins: entry.gamesWon, games: entry.gamesPlayed })}
              </Text>
            </View>
          </View>
          {showChip ? (
            <View style={styles.open}>
              <Text style={styles.openLabel}>{t('menu.viewRecord')}</Text>
            </View>
          ) : null}
        </Pressable>
      ))}
      {entries.length > shown ? (
        <Button onPress={() => setShown((count) => count + PAGE_SIZE)} variant="secondary">
          {t('menu.showMore')}
        </Button>
      ) : null}
      <Text style={styles.hint}>{t('leaderboard.hint')}</Text>
      <Text style={styles.hint}>{t('leaderboard.calculation')}</Text>
    </>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  body: { gap: 14 },
  hint: { color: palette.text.secondary, fontSize: 13, lineHeight: 20 },
  standing: {
    padding: 12,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    borderRadius: 10,
    backgroundColor: palette.surface.raised2,
    color: palette.text.primary,
    fontSize: 14,
    lineHeight: 20,
  },
  message: { color: palette.text.primary, fontSize: 16, paddingVertical: 20, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: palette.border.hairline,
  },
  pressed: { opacity: 0.72 },
  rank: { minWidth: 32, minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  // The first three are dealt a card.
  topRank: { borderRadius: 5, backgroundColor: palette.card.face },
  rankLabel: { color: palette.text.primary, fontSize: 17, fontWeight: '800' },
  topRankLabel: { color: palette.card.ink, fontSize: 21 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: palette.text.primary, fontSize: 16, fontWeight: '700' },
  result: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  rate: { color: palette.accent.strong, fontSize: 15, fontWeight: '800' },
  record: { color: palette.text.primary, fontSize: 12 },
  open: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: palette.accent.base,
    borderRadius: 8,
  },
  openLabel: { color: palette.accent.strong, fontSize: 13, fontWeight: '800' },
}));
