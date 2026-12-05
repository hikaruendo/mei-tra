'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type {
  SupportAdministration,
  SupportConversation,
  SupportConversationPage,
  SupportEvaluationPreview,
  SupportSettings,
  SupportStatus,
} from '@contracts/support';
import { useAuth } from '@/contexts/AuthContext';
import { Link } from '@/i18n/routing';
import { supportApi } from '@/lib/api/support';
import { SupportConversationList } from './SupportConversationList';
import { SupportMessages } from './SupportMessages';
import { SupportEvaluations } from './SupportEvaluations';
import styles from './SupportPanel.module.scss';

type Token = () => Promise<string>;
export function SupportAdminPanel() {
  const { user } = useAuth();
  return user ? <AdminSession key={user.id} /> : null;
}
function AdminSession() {
  const { getAccessToken } = useAuth();
  const t = useTranslations('support');
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<'inbox' | 'adminSettings' | 'comparisonTab'>(
    'inbox',
  );
  const token = useCallback(async () => {
    const v = await getAccessToken();
    if (!v) throw new Error('session');
    return v;
  }, [getAccessToken]);
  useEffect(() => {
    let active = true;
    void token()
      .then((v) => supportApi.capabilities(v))
      .then((c) => {
        if (active) setAllowed(c.operator);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [token]);
  return (
    <section className={styles.panel}>
      <Link className={styles.backLink} href="/support">
        ← {t('backToSupport')}
      </Link>
      <header className={styles.header}>
        <h1>{t('operator')}</h1>
      </header>
      {error && (
        <p role="alert" className={styles.error}>
          {t('error')}
        </p>
      )}
      {allowed === null && !error && <p role="status">{t('loading')}</p>}
      {allowed === false && <p>{t('adminOnly')}</p>}
      {allowed && (
        <>
          <div
            className={styles.tabs}
            role="tablist"
            aria-label={t('adminNavigation')}
          >
            {(['inbox', 'adminSettings', 'comparisonTab'] as const).map(
              (value) => (
                <button
                  key={value}
                  id={`support-${value}`}
                  role="tab"
                  aria-selected={tab === value}
                  aria-controls="support-admin-content"
                  onClick={() => setTab(value)}
                >
                  {t(value)}
                </button>
              ),
            )}
          </div>
          <div
            id="support-admin-content"
            role="tabpanel"
            aria-labelledby={`support-${tab}`}
          >
            {tab === 'inbox' ? (
              <AdminInbox token={token} />
            ) : tab === 'adminSettings' ? (
              <AdminSettings token={token} />
            ) : (
              <SupportEvaluations token={token} />
            )}
          </div>
        </>
      )}
    </section>
  );
}
function AdminInbox({ token }: { token: Token }) {
  const t = useTranslations('support');
  const [page, setPage] = useState<SupportConversationPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const previousSelection = useRef<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const alive = useRef(true);
  const flight = useRef(false);
  const load = useCallback(
    async (cursor: SupportConversationPage['nextCursor'] = null) => {
      if (flight.current) return;
      flight.current = true;
      setLoading(true);
      setError(false);
      try {
        const next = await supportApi.adminConversations(await token(), cursor);
        if (alive.current)
          setPage((previous) =>
            cursor && previous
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
        flight.current = false;
        if (alive.current) setLoading(false);
      }
    },
    [token],
  );
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);
  const updated = useCallback(
    (value: SupportConversation) =>
      setPage((previous) =>
        previous
          ? {
              ...previous,
              conversations: previous.conversations.map((row) =>
                row.id === value.id
                  ? {
                      ...row,
                      status: value.status,
                      preview: value.preview,
                      updatedAt: value.updatedAt,
                    }
                  : row,
              ),
            }
          : previous,
      ),
    [],
  );
  useEffect(() => {
    if (previousSelection.current === selected) return;
    previousSelection.current = selected;
    anchor.current?.scrollIntoView({ block: 'start' });
    anchor.current?.focus({ preventScroll: true });
  }, [selected]);
  return (
    <div ref={anchor} tabIndex={-1}>
      {selected ? (
        <>
          <button className={styles.backLink} onClick={() => setSelected(null)}>
            ← {t('backToInbox')}
          </button>
          <AdminThread
            key={selected}
            id={selected}
            token={token}
            onUpdate={updated}
          />
        </>
      ) : (
        <>
          <h2>{t('inbox')}</h2>
          {error && (
            <p role="alert" className={styles.error}>
              {t('error')}
            </p>
          )}
          <SupportConversationList
            operator
            page={page}
            loading={loading}
            onMore={() => void load(page?.nextCursor)}
            onSelect={setSelected}
          />
        </>
      )}
    </div>
  );
}

function AdminThread({
  id,
  token,
  onUpdate,
}: {
  id: string;
  token: Token;
  onUpdate: (value: SupportConversation) => void;
}) {
  const t = useTranslations('support');
  const [current, setCurrent] = useState<SupportConversation | null>(null);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<SupportEvaluationPreview | null>(null);
  const [privacyReviewed, setPrivacyReviewed] = useState(false);
  const alive = useRef(true);
  const flight = useRef(false);
  const revision = useRef(0);
  useEffect(() => {
    let active = true;
    alive.current = true;
    const refresh = () => {
      if (flight.current || document.visibilityState === 'hidden') return;
      const run = revision.current;
      void token()
        .then((v) => supportApi.get(id, v))
        .then((c) => {
          if (active && revision.current === run) setCurrent(c);
        })
        .catch(() => {
          if (active) setError(true);
        });
    };
    refresh();
    const timer = setInterval(refresh, 2000);
    return () => {
      active = false;
      alive.current = false;
      clearInterval(timer);
    };
  }, [id, token]);
  const act = async (action: () => Promise<void>) => {
    if (flight.current) return;
    flight.current = true;
    revision.current++;
    setBusy(true);
    setError(false);
    setNotice(null);
    try {
      await action();
    } catch {
      if (alive.current) setError(true);
    } finally {
      flight.current = false;
      revision.current++;
      if (alive.current) setBusy(false);
    }
  };
  const status = (value: SupportStatus) =>
    void act(async () => {
      const next = await supportApi.status(id, value, await token());
      if (alive.current) {
        setCurrent(next);
        onUpdate(next);
        setNotice('statusSaved');
      }
    });
  return (
    <>
      {error && (
        <p role="alert" className={styles.error}>
          {t('error')}
        </p>
      )}
      {notice && (
        <p role="status" className={styles.success}>
          {t(notice)}
        </p>
      )}
      {!current ? (
        !error && <p role="status">{t('loading')}</p>
      ) : (
        <>
          <div className={styles.actions} role="group" aria-label={t('inbox')}>
            {(['unreviewed', 'planned', 'done'] as const).map((value) => (
              <button
                key={value}
                disabled={busy}
                aria-pressed={current.status === value}
                onClick={() => status(value)}
              >
                {t(`status.${value}`)}
              </button>
            ))}
          </div>
          <SupportMessages conversation={current} operator />
          <details className={styles.details}>
            <summary>{t('comparisonTab')}</summary>
            {!current.comparisonAllowed ? (
              <p className={styles.hint}>{t('notPermitted')}</p>
            ) : (
              <>
                <button
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      const next = await supportApi.previewEvaluation(
                        id,
                        await token(),
                      );
                      if (alive.current) {
                        setPreview(next);
                        setPrivacyReviewed(false);
                      }
                    })
                  }
                >
                  {t('previewEvaluation')}
                </button>
                {preview && (
                  <>
                    <pre className={styles.preview}>
                      {preview.document.input.messages
                        .map((m) => `${m.role}: ${m.content}`)
                        .join('\n\n')}
                    </pre>
                    <label className={styles.consent}>
                      <input
                        type="checkbox"
                        checked={privacyReviewed}
                        onChange={(e) => setPrivacyReviewed(e.target.checked)}
                      />
                      {t('reviewPrivacy')}
                    </label>
                    <button
                      className={styles.primaryButton}
                      disabled={busy || !privacyReviewed}
                      onClick={() =>
                        void act(async () => {
                          await supportApi.createEvaluation(
                            id,
                            preview.hash,
                            await token(),
                          );
                          if (alive.current) {
                            setPreview(null);
                            setPrivacyReviewed(false);
                            setNotice('evaluationSaved');
                          }
                        })
                      }
                    >
                      {t('createEvaluation')}
                    </button>
                  </>
                )}
              </>
            )}
          </details>
        </>
      )}
    </>
  );
}
function AdminSettings({ token }: { token: Token }) {
  const t = useTranslations('support');
  const [admin, setAdmin] = useState<SupportAdministration | null>(null);
  const [draft, setDraft] = useState<SupportSettings | null>(null);
  const [pilotIds, setPilotIds] = useState('');
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    let active = true;
    alive.current = true;
    void token()
      .then((v) => supportApi.admin(v))
      .then((next) => {
        if (active) {
          setAdmin(next);
          setDraft(next.settings);
          setPilotIds(next.settings.pilotIds.join(', '));
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      alive.current = false;
    };
  }, [token]);
  const save = async () => {
    if (!draft || busy) return;
    setBusy(true);
    setError(false);
    setSaved(false);
    try {
      const next = await supportApi.settings(
        { ...draft, pilotIds: pilotIds.split(/[,\s]+/).filter(Boolean) },
        await token(),
      );
      if (alive.current) {
        setAdmin(next);
        setDraft(next.settings);
        setSaved(true);
      }
    } catch {
      if (alive.current) setError(true);
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  return (
    <>
      <h2>{t('adminSettings')}</h2>
      {error && (
        <p role="alert" className={styles.error}>
          {t('error')}
        </p>
      )}
      {saved && (
        <p role="status" className={styles.success}>
          {t('settingsSaved')}
        </p>
      )}
      {!admin || !draft ? (
        !error && <p role="status">{t('loading')}</p>
      ) : (
        <>
          <p className={styles.budget}>
            {t('budget', { amount: admin.estimatedYen.toFixed(2) })}
          </p>
          {admin.estimatedYen >= 800 && (
            <p role="alert" className={styles.error}>
              {t('budgetWarning')}
            </p>
          )}
          <form
            className={styles.settingsForm}
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label className={styles.consent}>
              <input
                type="checkbox"
                checked={draft.paused}
                disabled={busy}
                onChange={(e) => {
                  setSaved(false);
                  setDraft({ ...draft, paused: e.target.checked });
                }}
              />
              {t('pause')}
            </label>
            <label>
              {t('rollout')}
              <select
                value={draft.rollout}
                disabled={busy}
                onChange={(e) => {
                  setSaved(false);
                  setDraft({
                    ...draft,
                    rollout: e.target.value as SupportSettings['rollout'],
                  });
                }}
              >
                <option value="operators">{t('operatorsOnly')}</option>
                <option value="pilot">{t('pilot')}</option>
                <option value="all">{t('all')}</option>
              </select>
            </label>
            {draft.rollout === 'pilot' && (
              <label>
                {t('pilotIds')}
                <textarea
                  value={pilotIds}
                  disabled={busy}
                  onChange={(e) => {
                    setSaved(false);
                    setPilotIds(e.target.value);
                  }}
                  rows={3}
                />
              </label>
            )}
            <label>
              {t('provider')}
              <select
                value={draft.provider}
                disabled={busy}
                onChange={(e) => {
                  setSaved(false);
                  setDraft({
                    ...draft,
                    provider: e.target.value as SupportSettings['provider'],
                  });
                }}
              >
                <option value="api">API</option>
                <option value="local">Local</option>
              </select>
            </label>
            <button
              className={styles.primaryButton}
              type="submit"
              disabled={busy}
            >
              {t('save')}
            </button>
          </form>
        </>
      )}
    </>
  );
}
