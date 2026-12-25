import { Text } from '@/components/ui/Text';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { loadPublicPlayerProfile } from '@meitra/api-client/public-player-profile';
import { useAuth } from '@/context/AuthContext';
import { publicPlayerProfileApi } from '@/lib/public-player-profile-api';
import { themedStyles } from '@/theme/themed';
import type { MobilePlayer } from '@/types/game';

interface PlayerAvatarProps {
  player: MobilePlayer;
  size: number;
}

export function PlayerAvatar({ player, size }: PlayerAvatarProps) {
  const styles = useStyles();
  const { getAccessToken } = useAuth();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);

    if (player.isCOM || !player.userId || !player.isAuthenticated) {
      setAvatarUrl(null);
      return;
    }

    return loadPublicPlayerProfile({
      client: publicPlayerProfileApi,
      userId: player.userId,
      getAccessToken,
      onLoaded: (profile) => setAvatarUrl(profile.avatarUrl ?? null),
      onFailed: () => setAvatarUrl(null),
    });
  }, [
    getAccessToken,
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
