'use client';

import { useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { groupPlayerTitles, type PlayerTitleDto, type PlayerTitleKey } from '@contracts/titles';
import { usePlayerTitles } from '@/hooks/usePlayerTitles';
import { TitleIcon } from './TitleIcon';
import styles from './PlayerTitlesSection.module.scss';

/** 自分の称号の一覧。取ったものを押すと付け外しできる。 */
export function PlayerTitlesSection() {
  const t = useTranslations('titles');
  const locale = useLocale() as 'ja' | 'en';
  const { titles, loading, failed, saving, wearFailed, wear, markSeen } = usePlayerTitles('records');
  const fresh = titles?.titles.filter((title) => title.isNew).map(({ key }) => key).join(',') ?? '';

  // 一覧で見た称号を、次の対局の終わりにもう一度知らせない。
  useEffect(() => {
    if (fresh) void markSeen(fresh.split(',') as PlayerTitleKey[]);
  }, [fresh, markSeen]);

  // 称号を止めているサーバーでは、見出しも出さない。
  if (!loading && !failed && !titles) return null;

  const progressText = ({ key, measure, target, progress, earned }: PlayerTitleDto) => {
    if (titles?.worn === key) return t('worn');
    if (earned) return t('earned');
    return t(`remaining.${measure}`, { count: (target - progress).toLocaleString('en-US') });
  };

  return (
    <section className={styles.section} aria-label={t('title')}>
      <h3 className={styles.heading}>{t('title')}</h3>
      <p className={styles.hint}>{t('hint')}</p>
      {loading && <p role="status" className={styles.hint}>{t('loading')}</p>}
      {failed && <p role="alert" className={styles.error}>{t('error')}</p>}
      {wearFailed && <p role="alert" className={styles.error}>{t('wearFailed')}</p>}
      {titles && groupPlayerTitles(titles.titles).map(({ group, titles: items }) => (
        <div key={group} className={styles.group}>
          <h4 id={`titles-${group}`}>{t(`groups.${group}`)}</h4>
          <ul className={styles.grid} aria-labelledby={`titles-${group}`}>
            {items.map((title) => {
              const name = title.name[locale];
              const worn = titles.worn === title.key;
              const body = <>
                <TitleIcon title={title.key} size={72} plain={!title.earned} />
                <span className={styles.name}>{name}</span>
                <span className={styles.condition}>
                  {t(`conditions.${title.measure}`, { target: title.target.toLocaleString('en-US') })}
                </span>
                <span className={worn ? styles.wornText : styles.progress}>{progressText(title)}</span>
              </>;
              return (
                <li key={title.key}>
                  {title.earned ? (
                    <button
                      type="button"
                      className={`${styles.item} ${worn ? styles.worn : ''}`}
                      aria-pressed={worn}
                      title={t(worn ? 'takeOffLabel' : 'wearLabel', { title: name })}
                      disabled={saving}
                      onClick={() => { void wear(worn ? null : title.key); }}
                    >
                      {body}
                    </button>
                  ) : (
                    <div className={styles.item}>{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
