'use client';
import { useLocale, useTranslations } from 'next-intl';
import type { SupportConversation } from '@contracts/support';
import { Link } from '@/i18n/routing';
import styles from './SupportPanel.module.scss';

export function SupportMessages({
  conversation,
  operator = false,
}: {
  conversation: SupportConversation;
  operator?: boolean;
}) {
  const t = useTranslations('support');
  const locale = useLocale();
  return (
    <div className={styles.messages} aria-live="polite">
      {operator && conversation.authorUserId && (
        <Link
          className={styles.backLink}
          href={`/players/${conversation.authorUserId}`}
        >
          {t('playerProfile')}
          <span aria-hidden> →</span>
        </Link>
      )}
      {conversation.messages?.map((m, index, messages) => (
        <article
          key={m.id}
          className={operator ? styles.message : styles.chatExchange}
        >
          <div className={styles.messageMeta}>
            <strong>{t(operator ? 'sender' : 'you')}</strong>
            <span>
              {t('received')} · {new Date(m.createdAt).toLocaleString(locale)}
            </span>
          </div>
          <p className={!operator ? styles.userBubble : undefined}>{m.body}</p>
          {m.answer ? (
            <div className={operator ? styles.reply : styles.botBubble}>
              <strong>{t('aiLabel')}</strong>
              <p>{m.answer}</p>
            </div>
          ) : index === messages.length - 1 ? (
            <p className={styles.hint}>
              {t(
                m.state === 'pending' || m.state === 'running'
                  ? 'waiting'
                  : 'noAnswer',
              )}
            </p>
          ) : null}
          {operator && m.summary && (
            <details className={styles.details}>
              <summary>{t('summary')}</summary>
              <p>{m.summary}</p>
            </details>
          )}
        </article>
      ))}
    </div>
  );
}
