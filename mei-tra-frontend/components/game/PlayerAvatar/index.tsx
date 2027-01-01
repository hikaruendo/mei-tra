import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { Player } from '@/types/game.types';
import { getPlayerProfile, getDefaultAvatarUrl, PlayerProfile } from '@/lib/utils/profileUtils';
import { useAuth } from '@/hooks/useAuth';
import { PlayerIdentityChip } from '@/components/game/PlayerIdentityChip';
import { TitleBadge, WornTitle } from '@/components/titles/WornTitle';
import styles from './index.module.scss';

interface PlayerAvatarProps {
  player: Player;
  size?: 'small' | 'medium' | 'large';
  showName?: boolean;
  /** `inline` leaves the placing to a parent grid with the areas `avatar`, `name` and `note`. */
  layout?: 'stacked' | 'inline';
  /** With `inline`, what stands in the title's place when no title is worn. */
  note?: React.ReactNode;
  className?: string;
}

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  player,
  size = 'medium',
  showName = true,
  layout = 'stacked',
  note,
  className = '',
}) => {
  const { getAccessToken } = useAuth();
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [imageError, setImageError] = useState(false);
  const loadedUserRef = useRef<string | null>(null);
  const {
    seatId,
    userId,
    isAuthenticated,
    isCOM,
    name,
    profileRevision,
  } = player;

  useEffect(() => {
    let cancelled = false;

    getPlayerProfile({ name, userId, isAuthenticated }, getAccessToken).then((nextProfile) => {
      if (cancelled) {
        return;
      }

      // 対局中の読み直しに失敗しても、同じ人の絵と称号は残す。
      if (!nextProfile.isAuthenticated && userId && loadedUserRef.current === userId) return;
      loadedUserRef.current = nextProfile.isAuthenticated ? userId ?? null : null;

      setProfile((previousProfile) => {
        if (
          !nextProfile.isAuthenticated &&
          !userId &&
          !isCOM &&
          previousProfile?.isAuthenticated
        ) {
          return previousProfile;
        }

        return nextProfile;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    seatId,
    userId,
    isAuthenticated,
    isCOM,
    name,
    profileRevision,
    getAccessToken,
  ]);

  useEffect(() => {
    setImageError(false);
  }, [seatId, profile?.avatarUrl]);

  const handleImageError = () => {
    setImageError(true);
  };

  const getAvatarSrc = (): string => {
    if (imageError || !profile?.avatarUrl) {
      return getDefaultAvatarUrl();
    }
    return profile.avatarUrl;
  };

  const getSizePixels = () => {
    switch (size) {
      case 'small':
        return 56;
      case 'large':
        return 80;
      case 'medium':
      default:
        return 64;
    }
  };

  const displayName = profile?.displayName || player.name;
  const sizePixels = getSizePixels();
  const isDefaultAvatar = imageError || !profile?.avatarUrl;
  const avatarSrc = getAvatarSrc();

  const wornTitle = showName && !isCOM ? profile?.wornTitle : null;
  const identity = showName && (
    <PlayerIdentityChip
      name={displayName}
      size={size === 'small' ? 'compact' : 'default'}
      align={layout === 'inline' ? 'left' : 'center'}
      className={styles.playerName}
    />
  );

  return (
    <div className={`${styles.playerAvatar} ${styles[size]} ${layout === 'inline' ? styles.inline : ''} ${className}`}>
      <div className={styles.avatarContainer}>
        <Image
          src={avatarSrc}
          alt={`${displayName}'s avatar`}
          width={sizePixels}
          height={sizePixels}
          className={styles.avatarImage}
          onError={handleImageError}
          priority={false}
          unoptimized={isDefaultAvatar}
        />
        {player.isCOM && (
          <div className={styles.comBadge}>
            <span className={styles.comIcon}>🤖</span>
          </div>
        )}
      </div>
      {layout === 'inline' ? <><div className={styles.identity}>{identity}</div><div className={styles.note}>{wornTitle ? <WornTitle title={wornTitle} /> : note}</div></> : identity}
      {/* 手番の時計と同じ、枠の右上の角に絵だけを重ねる。 */}
      {layout === 'stacked' && wornTitle && (
        <span className={styles.cornerTitle}><TitleBadge title={wornTitle} /></span>
      )}
    </div>
  );
};
