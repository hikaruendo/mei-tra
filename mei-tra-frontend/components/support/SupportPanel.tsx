'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type {
  SupportCapabilities,
  SupportConversation,
  SupportConversationPage,
  SupportConversationCursor,
} from '@contracts/support';
import { SUPPORT_AI_CONSENT_VERSION } from '@contracts/support';
import { useAuth } from '@/contexts/AuthContext';
import { Link } from '@/i18n/routing';
import { supportApi } from '@/lib/api/support';
import { SupportConversationList } from './SupportConversationList';
import { SupportMessages } from './SupportMessages';
import { SupportPrivacy } from './SupportPrivacy';
import styles from './SupportPanel.module.scss';

type Props = {
  active?: boolean;
  hasUpdates?: boolean;
  onUpdateSeen?: () => void;
};
type Pending = { id: string; requestId: string; body: string };
export function SupportPanel(props: Props) {
  const { user } = useAuth();
  return user ? <SupportPanelSession key={user.id} {...props} /> : null;
}
function SupportPanelSession({
  active = true,
  hasUpdates = false,
  onUpdateSeen,
}: Props) {
  const { getAccessToken } = useAuth();
  const locale = useLocale() === 'ja' ? 'ja' : 'en';
  const t = useTranslations('support');
  const heading = useRef<HTMLHeadingElement>(null);
  const previousView = useRef('new');
  const feed = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [cap, setCap] = useState<SupportCapabilities | null>(null);
  const [view, setView] = useState<'new' | 'history' | 'thread'>('new');
  const [page, setPage] = useState<SupportConversationPage | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const historyRequest = useRef<AbortController | null>(null);
  const [current, setCurrent] = useState<SupportConversation | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [approvedDrafts, setApprovedDrafts] = useState<Set<string>>(new Set());
  const sending = useRef(false);
  const mutation = useRef(0);
  const selected = useRef<string | null>(null);
  const drafts = useRef(new Map<string, string>());
  const pending = useRef(new Map<string, Pending>());
  const alive = useRef(true);
  const token = useCallback(async () => {
    const value = await getAccessToken();
    if (!value) throw new Error('session');
    return value;
  }, [getAccessToken]);
  useEffect(() => {
    let active = true;
    alive.current = true;
    void token()
      .then((v) => supportApi.capabilities(v))
      .then((c) => {
        if (active) setCap(c);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      alive.current = false;
    };
  }, [token]);
  useEffect(() => {
    if (!active || view !== 'thread' || !current?.id) return;
    let listening = true;
    const id = current.id;
    const controller = new AbortController();
    const refresh = () => {
      if (sending.current || document.visibilityState === 'hidden') return;
      const revision = mutation.current;
      void token()
        .then((v) => supportApi.get(id, v, controller.signal))
        .then((c) => {
          if (
            listening &&
            selected.current === id &&
            mutation.current === revision
          )
            setCurrent(c);
        })
        .catch(() => undefined);
    };
    const timer = setInterval(refresh, 2000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      listening = false;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [active, view, current?.id, token]);
  useEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    heading.current?.focus({ preventScroll: true });
    follow.current = true;
  }, [view]);
  const lastMessage = current?.messages?.at(-1);
  useEffect(() => {
    if (active && follow.current && feed.current)
      feed.current.scrollTop = feed.current.scrollHeight;
  }, [
    active,
    current?.id,
    lastMessage?.id,
    lastMessage?.state,
    lastMessage?.answer,
    busy,
  ]);
  const loadHistory = useCallback(
    async (cursor: SupportConversationCursor | null = null) => {
      if (historyRequest.current) return;
      const controller = new AbortController();
      historyRequest.current = controller;
      setHistoryBusy(true);
      setError(false);
      try {
        const accessToken = await token();
        if (controller.signal.aborted) return;
        const next = await supportApi.list(
          accessToken,
          cursor,
          controller.signal,
        );
        if (alive.current && !controller.signal.aborted)
          setPage((previous) =>
            cursor && previous
              ? {
                  ...next,
                  conversations: [
                    ...previous.conversations,
                    ...next.conversations.filter(
                      (c) =>
                        !previous.conversations.some(
                          (old) => old.id === c.id,
                        ),
                    ),
                  ],
                }
              : next,
          );
      } catch {
        if (alive.current && !controller.signal.aborted) setError(true);
      } finally {
        if (historyRequest.current === controller) {
          historyRequest.current = null;
          if (alive.current) setHistoryBusy(false);
        }
      }
    },
    [token],
  );

  useEffect(() => {
    if (!active || view !== 'history') return;
    void loadHistory();
    return () => {
      historyRequest.current?.abort();
      historyRequest.current = null;
      if (alive.current) setHistoryBusy(false);
    };
  }, [active, view, loadHistory]);

  const startNew = () => {
    if (sending.current) return;
    selected.current = null;
    setCurrent(null);
    setSelecting(false);
    setView('new');
    setText(drafts.current.get('new') || '');
    setError(false);
  };
  const showHistory = () => {
    if (sending.current) return;
    selected.current = null;
    setCurrent(null);
    setSelecting(false);
    setView('history');
    setError(false);
    if (active && view === 'history') void loadHistory();
  };
  const choose = async (id: string) => {
    if (sending.current) return;
    selected.current = id;
    setCurrent(null);
    setSelecting(true);
    setView('thread');
    setText(drafts.current.get(id) || '');
    setError(false);
    try {
      const c = await supportApi.get(id, await token());
      if (!alive.current) return;
      if (selected.current === id) setCurrent(c);
      if (page?.conversations.some((row) => row.id === id && row.hasUpdate)) {
        setPage((previous) =>
          previous && {
            ...previous,
            conversations: previous.conversations.map((row) =>
              row.id === id ? { ...row, hasUpdate: false } : row,
            ),
          },
        );
        onUpdateSeen?.();
      }
    } catch {
      if (alive.current && selected.current === id) setError(true);
    } finally {
      if (alive.current && selected.current === id) setSelecting(false);
    }
  };
  const changeText = (value: string) => {
    drafts.current.set(selected.current ?? 'new', value);
    setText(value);
  };
  const draftKey = current?.id ?? 'new';
  const consentGranted =
    current?.aiConsentVersion === SUPPORT_AI_CONSENT_VERSION ||
    approvedDrafts.has(draftKey);
  const send = async () => {
    if (
      !consentGranted ||
      sending.current ||
      selecting ||
      !text.trim() ||
      (current && !current.owned)
    )
      return;
    const draftKey = selected.current ?? 'new';
    follow.current = true;
    sending.current = true;
    setBusy(true);
    setError(false);
    mutation.current++;
    try {
      let request = pending.current.get(draftKey);
      if (!request || request.body !== text) {
        request = {
          id: selected.current ?? crypto.randomUUID(),
          requestId: crypto.randomUUID(),
          body: text,
        };
        pending.current.set(draftKey, request);
      }
      const c = await supportApi.submit(
        request.id,
        {
          aiConsentVersion: SUPPORT_AI_CONSENT_VERSION,
          requestId: request.requestId,
          body: request.body,
          locale,
          context: { screen: 'rooms', version: 'web' },
        },
        await token(),
      );
      if (!alive.current) return;
      selected.current = c.id;
      setCurrent(c);
      setView('thread');
      drafts.current.delete(draftKey);
      pending.current.delete(draftKey);
      setText('');
      setApprovedDrafts((previous) => {
        const next = new Set(previous);
        next.delete(draftKey);
        return next;
      });
    } catch {
      if (alive.current) setError(true);
    } finally {
      sending.current = false;
      mutation.current++;
      if (alive.current) setBusy(false);
    }
  };
  const composer =
    cap?.available && !selecting && (view === 'new' || current?.owned);
  return (
    <section
      className={`${styles.panel} ${styles.chatPanel}`}
      aria-label={t('title')}
    >
      <header className={styles.chatHeader}>
        <h1 ref={heading} tabIndex={-1}>
          {t(view === 'history' ? 'history' : 'title')}
        </h1>
        <nav className={styles.chatNavigation} aria-label={t('navigation')}>
          <button disabled={busy} onClick={startNew}>
            {t('write')}
          </button>
          <button
            disabled={busy}
            onClick={showHistory}
            aria-label={
              hasUpdates ? `${t('history')}: ${t('statusUpdated')}` : undefined
            }
          >
            {t('history')}
            {hasUpdates && <span className={styles.updateDot} aria-hidden />}
          </button>
        </nav>
      </header>
      <div
        ref={feed}
        className={styles.chatFeed}
        onScroll={() => {
          const el = feed.current;
          if (el)
            follow.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {error && (
          <p role="alert" className={styles.error}>
            {t(!cap ? 'loadError' : 'error')}
          </p>
        )}
        {!cap && error && (
          <button
            onClick={() => {
              setError(false);
              void token()
                .then((v) => supportApi.capabilities(v))
                .then((c) => {
                  if (alive.current) setCap(c);
                })
                .catch(() => {
                  if (alive.current) setError(true);
                });
            }}
          >
            {t('retry')}
          </button>
        )}
        {view === 'history' ? (
          <SupportConversationList
            page={page}
            loading={historyBusy}
            onMore={() => void loadHistory(page?.nextCursor ?? null)}
            onSelect={(id) => void choose(id)}
          />
        ) : (
          <>
            {view === 'new' && (
              <div className={styles.botBubble}>
                <strong>{t('aiLabel')}</strong>
                <p>{t('intro')}</p>
              </div>
            )}
            {selecting && <p role="status">{t('loading')}</p>}
            {current && <SupportMessages conversation={current} />}
            {busy && (
              <div className={styles.pendingMessage} aria-live="polite">
                <div className={styles.userBubble}>{text}</div>
                <p>{t('sending')}</p>
              </div>
            )}
            {!cap && !error ? (
              <p role="status">{t('loading')}</p>
            ) : cap && !cap.available ? (
              <p className={styles.hint}>{t('unavailable')}</p>
            ) : null}
            <details className={styles.details}>
              <summary>{t('chatSettings')}</summary>
              <SupportPrivacy />
              {cap?.operator && (
                <Link href="/support/admin">{t('manage')} →</Link>
              )}
            </details>
          </>
        )}
      </div>
      {composer && (
        <form
          className={styles.chatComposer}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          {current?.aiConsentVersion !== SUPPORT_AI_CONSENT_VERSION && (
            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={consentGranted}
                disabled={busy}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setApprovedDrafts((previous) => {
                    const next = new Set(previous);
                    if (checked) next.add(draftKey);
                    else next.delete(draftKey);
                    return next;
                  });
                }}
              />
              <span>{t('aiConsent')}</span>
            </label>
          )}
          <div className={styles.chatInputRow}>
            <textarea
              id="support-text"
              aria-label={t('message')}
              value={text}
              onChange={(e) => changeText(e.target.value)}
              placeholder={t('messagePlaceholder')}
              rows={2}
              maxLength={8000}
              disabled={busy}
            />
            <button
              className={styles.sendButton}
              aria-label={t(busy ? 'sending' : 'send')}
              type="submit"
              disabled={busy || !text.trim() || !consentGranted}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m22 2-7 20-4-9L2 9 22 2Z" />
                <path d="M22 2 11 13" />
              </svg>
              <span>{t(busy ? 'sending' : 'sendLabel')}</span>
            </button>
          </div>
          <p className={styles.disclosure}>{t('shortDisclosure')}</p>
        </form>
      )}
    </section>
  );
}
