import { Text } from '@/components/ui/Text';
import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { isKnownPlayerTitle, type PlayerTitleLabel } from '@meitra/contracts/titles';
import { ProfileApiError } from '@meitra/api-client/profile';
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
  onWornTitle?: (title: PlayerTitleLabel | null) => void;
}

export function PlayerAvatar({ player, size, onWornTitle }: PlayerAvatarProps) {
  const styles = useStyles();
  const { getAccessToken } = useAuth();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const profileRevision = useProfileRevision(player.userId);
  const [imageFailed, setImageFailed] = useState(false);
  const loadedUserRef = useRef<string | null>(null);

  useEffect(() => {
    setImageFailed(false);

    if (player.isCOM || !player.userId || !player.isAuthenticated) {
      loadedUserRef.current = null;
      setAvatarUrl(null);
      onWornTitle?.(null);
      return;
    }

    const userId = player.userId;
    return loadPublicPlayerProfile({
      client: publicPlayerProfileApi,
      userId,
      getAccessToken,
      onLoaded: (profile) => {
        loadedUserRef.current = userId;
        setAvatarUrl(profile.avatarUrl ?? null);
        onWornTitle?.(isKnownPlayerTitle(profile.wornTitle) ? profile.wornTitle : null);
      },
      onFailed: (error) => {
        // 対局中の読み直しに失敗しても、同じ人の絵と称号は残す。
        const gone = error instanceof ProfileApiError && error.status === 404;
        if (loadedUserRef.current === userId && !gone) return;
        loadedUserRef.current = null;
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
