'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type {
  SupportCapabilities,
  SupportConversation,
  SupportConversationPage,
} from '@contracts/support';
import { useAuth } from '@/contexts/AuthContext';
import { Link } from '@/i18n/routing';
import { supportApi } from '@/lib/api/support';
import { SupportConversationList } from './SupportConversationList';
import { SupportMessages } from './SupportMessages';
import { SupportPrivacy } from './SupportPrivacy';
import styles from './SupportPanel.module.scss';

type Props = { screen?: 'help' | 'room'; mode?: 'normal' | 'pro' };
type Pending = { id: string; requestId: string; body: string };
export function SupportPanel(props: Props) {
  const { user } = useAuth();
  return user ? <SupportPanelSession key={user.id} {...props} /> : null;
}
function SupportPanelSession({ screen = 'help', mode }: Props) {
  const { getAccessToken } = useAuth();
  const locale = useLocale() === 'ja' ? 'ja' : 'en';
  const t = useTranslations('support');
  const heading = useRef<HTMLHeadingElement>(null);
  const previousView = useRef('new');
  const [cap, setCap] = useState<SupportCapabilities | null>(null);
  const [view, setView] = useState<'new' | 'history' | 'thread'>('new');
  const [page, setPage] = useState<SupportConversationPage | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const historyFlight = useRef(false);
  const [current, setCurrent] = useState<SupportConversation | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<'sent' | 'consentSaved' | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const mutation = useRef(0);
  const consentPending = useRef(false);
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
    if (view !== 'thread' || !current?.id) return;
    let active = true;
    const id = current.id;
    const controller = new AbortController();
    const refresh = () => {
      if (
        consentPending.current ||
        sending.current ||
        document.visibilityState === 'hidden'
      )
        return;
      const revision = mutation.current;
      void token()
        .then((v) => supportApi.get(id, v, controller.signal))
        .then((c) => {
          if (
            active &&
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
      active = false;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [view, current?.id, token]);
  useEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, [view]);
  const loadHistory = async (more = false) => {
    if (historyFlight.current) return;
    const cursor = more ? page?.nextCursor : null;
    if (more && !cursor) return;
    historyFlight.current = true;
    setHistoryBusy(true);
    setError(false);
    try {
      const next = await supportApi.list(await token(), cursor);
      if (alive.current)
        setPage((previous) =>
          more && previous
            ? {
                ...next,
                conversations: [
                  ...previous.conversations,
                  ...next.conversations.filter(
                    (c) =>
                      !previous.conversations.some((old) => old.id === c.id),
                  ),
                ],
              }
            : next,
        );
    } catch {
      if (alive.current) setError(true);
    } finally {
      historyFlight.current = false;
      if (alive.current) setHistoryBusy(false);
    }
  };
  const startNew = () => {
    if (sending.current) return;
    selected.current = null;
    setCurrent(null);
    setSelecting(false);
    setView('new');
    setText(drafts.current.get('new') || '');
    setError(false);
    setNotice(null);
  };
  const showHistory = () => {
    if (sending.current) return;
    selected.current = null;
    setCurrent(null);
    setSelecting(false);
    setView('history');
    setError(false);
    setNotice(null);
    void loadHistory();
  };
  const choose = async (id: string) => {
    if (sending.current) return;
    selected.current = id;
    setCurrent(null);
    setSelecting(true);
    setView('thread');
    setText(drafts.current.get(id) || '');
    setError(false);
    setNotice(null);
    try {
      const c = await supportApi.get(id, await token());
      if (alive.current && selected.current === id) setCurrent(c);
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
  const send = async () => {
    if (
      sending.current ||
      selecting ||
      !text.trim() ||
      (current && !current.owned)
    )
      return;
    const draftKey = selected.current ?? 'new';
    sending.current = true;
    setBusy(true);
    setError(false);
    setNotice(null);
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
          requestId: request.requestId,
          body: request.body,
          locale,
          context: { screen, ...(mode ? { mode } : {}), version: 'web' },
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
      setNotice('sent');
    } catch {
      if (alive.current) setError(true);
    } finally {
      sending.current = false;
      mutation.current++;
      if (alive.current) setBusy(false);
    }
  };
  const consent = async (allowed: boolean) => {
    if (!current || consentPending.current) return;
    const id = current.id;
    const before = current.comparisonAllowed;
    consentPending.current = true;
    mutation.current++;
    setConsentBusy(true);
    setNotice(null);
    setCurrent((value) =>
      value?.id === id ? { ...value, comparisonAllowed: allowed } : value,
    );
    try {
      const c = await supportApi.consent(id, allowed, await token());
      if (alive.current && selected.current === id) {
        setCurrent(c);
        setNotice('consentSaved');
      }
    } catch {
      if (alive.current && selected.current === id) {
        setCurrent((value) =>
          value?.id === id ? { ...value, comparisonAllowed: before } : value,
        );
        setError(true);
      }
    } finally {
      mutation.current++;
      consentPending.current = false;
      if (alive.current) setConsentBusy(false);
    }
  };
  return (
    <section className={styles.panel} aria-label={t('title')}>
      <header className={styles.header}>
        <h1 ref={heading} tabIndex={-1}>
          {t(view === 'history' ? 'history' : 'title')}
        </h1>
        {view === 'new' && <p className={styles.hint}>{t('intro')}</p>}
      </header>
      <nav className={styles.tabs} aria-label={t('navigation')}>
        <button
          aria-pressed={view === 'new'}
          disabled={busy}
          onClick={startNew}
        >
          {t('write')}
        </button>
        <button
          aria-pressed={view !== 'new'}
          disabled={busy}
          onClick={showHistory}
        >
          {t('history')}
        </button>
      </nav>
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
      {notice && (
        <p role="status" className={styles.success}>
          {t(notice)}
        </p>
      )}
      {view === 'history' ? (
        <SupportConversationList
          page={page}
          loading={historyBusy}
          onMore={() => void loadHistory(true)}
          onSelect={(id) => void choose(id)}
        />
      ) : (
        <>
          {selecting && <p role="status">{t('loading')}</p>}
          {current && (
            <>
              <div className={styles.threadHeader}>
                <span className={styles.badge}>
                  {t(`status.${current.status}`)}
                </span>
              </div>
              <SupportMessages conversation={current} />
              <details className={styles.details}>
                <summary>{t('comparisonSettings')}</summary>
                <label className={styles.consent}>
                  <input
                    type="checkbox"
                    checked={current.comparisonAllowed}
                    disabled={consentBusy}
                    onChange={(e) => void consent(e.target.checked)}
                  />
                  {t('consent')}
                </label>
              </details>
            </>
          )}
          {!cap && !error ? (
            <p role="status">{t('loading')}</p>
          ) : cap && !cap.available ? (
            <p className={styles.hint}>{t('unavailable')}</p>
          ) : null}
          {cap?.available &&
            !selecting &&
            (view === 'new' || current?.owned) && (
              <form
                className={styles.composer}
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
              >
                <label htmlFor="support-text">
                  {t(current ? 'followUp' : 'message')}
                </label>
                <textarea
                  id="support-text"
                  value={text}
                  onChange={(e) => changeText(e.target.value)}
                  placeholder={t('messagePlaceholder')}
                  rows={5}
                  maxLength={8000}
                  disabled={busy}
                />
                <div className={styles.characterCount}>
                  {text.length.toLocaleString()} / 8,000
                </div>
                <p className={styles.disclosure}>{t('shortDisclosure')}</p>
                <button
                  className={styles.primaryButton}
                  type="submit"
                  disabled={busy || !text.trim()}
                >
                  {t(busy ? 'sending' : 'send')}
                  <span aria-hidden>→</span>
                </button>
              </form>
            )}
          <SupportPrivacy />
        </>
      )}
      {cap?.operator && screen !== 'room' && (
        <div className={styles.operatorLink}>
          <Link href="/support/admin">{t('manage')} →</Link>
        </div>
      )}
    </section>
  );
}
