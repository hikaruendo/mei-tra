'use client';
import { useLocale, useTranslations } from 'next-intl';
import type { SupportConversationPage } from '@contracts/support';
import styles from './SupportPanel.module.scss';

export function SupportConversationList({
  page,
  loading,
  onMore,
  onSelect,
  operator = false,
  emptyLabel,
}: {
  page: SupportConversationPage | null;
  loading: boolean;
  onMore: () => void;
  onSelect: (id: string) => void;
  operator?: boolean;
  emptyLabel?: string;
}) {
  const t = useTranslations('support');
  const locale = useLocale();
  return (
    <>
      {!page && loading && <p role="status">{t('loading')}</p>}
      {page?.conversations.length === 0 && !page.nextCursor && (
        <p className={styles.empty}>
          {emptyLabel ?? t(operator ? 'emptyInbox' : 'emptyHistory')}
        </p>
      )}
      <ul className={styles.list}>
        {page?.conversations.map((c) => (
          <li key={c.id}>
            <button
              className={styles.conversationRow}
              onClick={() => onSelect(c.id)}
              disabled={loading}
            >
              <span className={styles.rowTitle}>
                {c.hasUpdate && (
                  <span
                    className={styles.updateDot}
                    role="img"
                    aria-label={t('statusUpdated')}
                  />
                )}
                {c.preview || t('untitled')}
              </span>
              <span className={styles.rowMeta}>
                <time dateTime={c.updatedAt}>
                  {new Date(c.updatedAt).toLocaleDateString(locale)}
                </time>
                <span className={styles.badge}>{t(`status.${c.status}`)}</span>
              </span>
              <span className={styles.chevron} aria-hidden>
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
      {page?.nextCursor && (
        <button
          className={styles.moreButton}
          disabled={loading}
          onClick={onMore}
        >
          {t(loading ? 'loading' : 'loadMore')}
        </button>
      )}
    </>
  );
}
