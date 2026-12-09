'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/useAuth';
import { usePublicPlayerProfile } from '@/hooks/usePublicPlayerProfile';
import { Link } from '@/i18n/routing';
import styles from './SupportPanel.module.scss';

export function SupportAuthor({ userId }: { userId: string }) {
  const t = useTranslations('support');
  const { user, getAccessToken } = useAuth();
  const { profile, loading } = usePublicPlayerProfile(userId, user?.id, getAccessToken);
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const avatarUrl = profile?.avatarUrl;
  const name = profile?.displayName;

  return (
    <Link
      className={styles.authorCard}
      href={`/players/${userId}`}
      aria-label={name ? `${name} · ${t('playerProfile')}` : t('playerProfile')}
      aria-busy={loading}
      title={t('playerProfile')}
    >
      {avatarUrl && failedAvatar !== avatarUrl ? (
        <Image
          className={styles.authorAvatar}
          src={avatarUrl}
          alt=""
          width={48}
          height={48}
          unoptimized
          onError={() => setFailedAvatar(avatarUrl)}
        />
      ) : (
        <span className={styles.authorAvatar} aria-hidden="true">
          {loading ? '' : Array.from(name?.trim() || '')[0] || '?'}
        </span>
      )}
      <strong className={styles.authorName}>{name || t(loading ? 'loading' : 'playerProfile')}</strong>
      <span className={styles.authorArrow} aria-hidden="true">→</span>
    </Link>
  );
}
