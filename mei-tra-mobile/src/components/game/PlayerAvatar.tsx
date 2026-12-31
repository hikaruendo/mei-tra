import { Text } from '@/components/ui/Text';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { isPlayerTitleKey, type PlayerTitleKey } from '@meitra/contracts/titles';
import { loadPublicPlayerProfile } from '@meitra/api-client/public-player-profile';
import { useAuth } from '@/context/AuthContext';
import { useProfileRevision } from '@/lib/profile-revisions';
import { publicPlayerProfileApi } from '@/lib/public-player-profile-api';
import { themedStyles } from '@/theme/themed';
import type { MobilePlayer } from '@/types/game';

interface PlayerAvatarProps {
  player: MobilePlayer;
  size: number;
  /** 同じプロフィールから読んだ称号。名前の下に出す画面が受け取る。変わらない関数を渡す。 */
  onWornTitle?: (title: PlayerTitleKey | null) => void;
}

export function PlayerAvatar({ player, size, onWornTitle }: PlayerAvatarProps) {
  const styles = useStyles();
  const { getAccessToken } = useAuth();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const profileRevision = useProfileRevision(player.userId);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);

    if (player.isCOM || !player.userId || !player.isAuthenticated) {
      setAvatarUrl(null);
      onWornTitle?.(null);
      return;
    }

    return loadPublicPlayerProfile({
      client: publicPlayerProfileApi,
      userId: player.userId,
      getAccessToken,
      onLoaded: (profile) => {
        setAvatarUrl(profile.avatarUrl ?? null);
        onWornTitle?.(isPlayerTitleKey(profile.wornTitle) ? profile.wornTitle : null);
      },
      onFailed: () => {
        setAvatarUrl(null);
        onWornTitle?.(null);
      },
    });
  }, [
    getAccessToken,
    onWornTitle,
    profileRevision,
    player.isAuthenticated,
    player.isCOM,
    player.seatId,
    player.socketId,
    player.userId,
  ]);

  const radius = Math.round(size * 0.3);

  return (
    <View
      style={[
        styles.frame,
        player.isCOM && styles.comFrame,
        { width: size, height: size, borderRadius: radius },
      ]}
      testID={`player-avatar-${player.seatId}`}
    >
      {!player.isCOM && avatarUrl && !imageFailed ? (
        <Image
          accessibilityLabel={`${player.name} avatar`}
          onError={() => setImageFailed(true)}
          source={{ uri: avatarUrl }}
          style={{ width: size, height: size, borderRadius: radius }}
          testID={`player-avatar-image-${player.seatId}`}
        />
      ) : (
        <Text style={[styles.fallback, { fontSize: Math.round(size * 0.53) }]}>
          {player.isCOM ? '🤖' : '●'}
        </Text>
      )}
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  frame: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: colors.gold,
  },
  comFrame: {
    backgroundColor: colors.backgroundElevated,
  },
  fallback: {
    color: colors.text,
  },
}));
