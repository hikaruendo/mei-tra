'use client';

import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { isKnownPlayerTitle } from '@contracts/titles';
import { GAME_MODES } from '@contracts/room';
import { LEADERBOARD_MODE_LABEL_KEYS } from '@meitra/game-client/leaderboard-standing';
import { useAuth } from '@/hooks/useAuth';
import { usePublicPlayerProfile } from '@/hooks/usePublicPlayerProfile';
import { Navigation } from '@/components/layout/Navigation';
import { OwnedTitles } from '@/components/titles/OwnedTitles';
import { WornTitle } from '@/components/titles/WornTitle';
import { Footer } from '@/components/layout/Footer';
import { Link } from '@/i18n/routing';
import styles from './PublicPlayerProfile.module.scss';

export function PublicPlayerProfile({ userId }: { userId: string }) {
  const t = useTranslations('publicProfile');
  const ranking = useTranslations('leaderboard');
  const { user, getAccessToken } = useAuth();
  const { profile, loading, error } = usePublicPlayerProfile(userId, user?.id, getAccessToken);
  return <>
    <Navigation />
    <main className={styles.main}>
      <Link className={styles.back} href="/leaderboard">← {t('back')}</Link>
      <section className={styles.panel} aria-label={t('title')}>
        {loading ? <p role="status">{t('loading')}</p> : error || !profile ? <p role="alert">{t(error ?? 'error')}</p> : <>
          <div className={styles.identity}>
            {profile.avatarUrl ? <Image className={styles.avatar} src={profile.avatarUrl} alt="" width={80} height={80} unoptimized /> : <span className={styles.placeholder} aria-hidden="true">{profile.displayName.charAt(0)}</span>}
            <div className={styles.names}>
              <h1>{profile.displayName}</h1>
              {isKnownPlayerTitle(profile.wornTitle) && <WornTitle title={profile.wornTitle} />}
            </div>
          </div>
          <OwnedTitles titles={(profile.titles ?? []).filter(isKnownPlayerTitle)} />
          <h2>{t('recordTitle')}</h2>
          <p className={styles.hint}>{t('hint')}</p>
          <p className={styles.hint}>{t('calculation')}</p>
          <div className={styles.records}>{GAME_MODES.map((mode) => {
            const record = profile.records[mode];
            return <section key={mode} className={styles.record} aria-label={ranking(LEADERBOARD_MODE_LABEL_KEYS[mode])}>
              <h3>{ranking(LEADERBOARD_MODE_LABEL_KEYS[mode])}</h3>
              <dl>
                <div><dt>{t('matches')}</dt><dd>{record.gamesPlayed}</dd></div>
                <div><dt>{t('wins')}</dt><dd>{record.gamesWon}</dd></div>
                <div><dt>{t('losses')}</dt><dd>{record.gamesLost}</dd></div>
                <div><dt>{t('winRate')}</dt><dd>{record.gamesPlayed ? `${record.winRate.toFixed(1)}%` : '—'}</dd></div>
              </dl>
            </section>;
          })}</div>
        </>}
      </section>
    </main>
    <Footer />
  </>;
}
