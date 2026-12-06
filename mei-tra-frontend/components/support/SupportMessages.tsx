'use client';
import { useLocale, useTranslations } from 'next-intl';
import type { SupportConversation } from '@contracts/support';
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
      {conversation.messages?.map((m, index, messages) => (
        <article
          key={m.id}
          className={operator ? styles.message : styles.chatExchange}
        >
          <div className={styles.messageMeta}>
            <strong>{t('you')}</strong>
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
          {operator && (
            <details className={styles.details}>
              <summary>{t('screen')}</summary>
              <p>
                {m.context.screen} · {m.context.mode ?? '—'} ·{' '}
                {m.context.version ?? '—'}
              </p>
              {m.summary && (
                <p>
                  {t('summary')}：{m.summary}
                </p>
              )}
            </details>
          )}
        </article>
      ))}
    </div>
  );
}
