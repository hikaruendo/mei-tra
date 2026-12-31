'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import type { PlayerTitlesState } from '@/hooks/usePlayerTitles';
import { TitleIcon } from './TitleIcon';
import styles from './NewTitles.module.scss';

/** この対局で取った称号を、結果の画面で知らせる。画面に出した時点で知らせ済みにする。 */
export function NewTitles({ state }: { state: PlayerTitlesState }) {
  const t = useTranslations('titles');
  const { titles, saving, wearFailed, wear, markSeen } = state;
  const fresh = titles?.titles.filter((title) => title.isNew).map(({ key }) => key) ?? [];
  const shown = fresh.join(',');

  useEffect(() => {
    if (shown) void markSeen(shown.split(',') as typeof fresh);
  }, [shown, markSeen]);

  if (!titles || fresh.length === 0) return null;
  return (
    <section className={styles.section} aria-label={t('received')}>
      <h2 role="status">{t('received')}</h2>
      <ul>
        {fresh.map((key) => {
          const name = t(`names.${key}`);
          const worn = titles.worn === key;
          return (
            <li key={key}>
              <TitleIcon title={key} size={72} />
              <strong>{name}</strong>
              <button
                type="button"
                disabled={saving}
                aria-pressed={worn}
                aria-label={t(worn ? 'takeOffLabel' : 'wearLabel', { title: name })}
                onClick={() => { void wear(worn ? null : key); }}
              >
                {t(worn ? 'worn' : 'wear')}
              </button>
            </li>
          );
        })}
      </ul>
      {wearFailed && <p role="alert">{t('wearFailed')}</p>}
    </section>
  );
}
