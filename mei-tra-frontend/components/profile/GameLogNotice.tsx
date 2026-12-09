'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { useAuth } from '@/hooks/useAuth';
import styles from './GameLogNotice.module.scss';
export function GameLogNotice() {
  const { user } = useAuth();
  const userId = user?.id;
  const t = useTranslations('gameArchive');
  const [shownFor, setShownFor] = useState<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    try {
      if (localStorage.getItem(`game-log-notice:${userId}`) !== 'seen')
        setShownFor(userId);
    } catch {
      setShownFor(userId);
    }
  }, [userId]);
  if (!user || shownFor !== user.id) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(`game-log-notice:${user.id}`, 'seen');
    } catch {
      /* The notice can remain dismissible without storage. */
    }
    setShownFor(null);
  };
  return (
    <aside className={styles.notice} aria-label={t('settings')}>
      <p>{t('notice')}</p>
      <div className={styles.actions}>
        <Link href="/profile?settings=game-log" onClick={dismiss}>
          {t('settings')}
        </Link>
        <button type="button" onClick={dismiss}>
          {t('dismiss')}
        </button>
      </div>
    </aside>
  );
}
