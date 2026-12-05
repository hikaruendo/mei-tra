'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type {
  SupportAdministration,
  SupportCapabilities,
  SupportConversation,
  SupportEvaluation,
  SupportEvaluationPreview,
  SupportEvaluationFixture,
  SupportStatus,
} from '@contracts/support';
import { useAuth } from '@/contexts/AuthContext';
import { supportApi } from '@/lib/api/support';
import styles from './SupportPanel.module.scss';
export function SupportPanel(props: {
  screen?: 'help' | 'room';
  mode?: 'normal' | 'pro';
}) {
  const { user } = useAuth();
  return user ? <SupportPanelSession key={user.id} {...props} /> : null;
}
function SupportPanelSession({
  screen = 'help',
  mode,
}: {
  screen?: 'help' | 'room';
  mode?: 'normal' | 'pro';
}) {
  const { user, getAccessToken } = useAuth();
  const userId = user?.id;
  const locale = useLocale() === 'ja' ? 'ja' : 'en';
  const t = useTranslations('support');
  const [cap, setCap] = useState<SupportCapabilities | null>(null);
  const [list, setList] = useState<SupportConversation[]>([]);
  const [current, setCurrent] = useState<SupportConversation | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const mutation = useRef(0);
  const consentPending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [admin, setAdmin] = useState<SupportAdministration | null>(null);
  const [evaluations, setEvaluations] = useState<SupportEvaluation[]>([]);
  const [evaluation, setEvaluation] = useState<unknown>(null);
  const [preview, setPreview] = useState<SupportEvaluationPreview | null>(null);
  const [privacyReviewed, setPrivacyReviewed] = useState(false);
  const [fixtures, setFixtures] = useState<SupportEvaluationFixture[]>([]);
  const evaluationSelection = useRef<string | null>(null);
  const [selectedEvaluation, setSelectedEvaluation] =
    useState<SupportEvaluation | null>(null);
  const [useful, setUseful] = useState('');
  const [majorError, setMajorError] = useState('');
  const [pilotIds, setPilotIds] = useState('');
  const pending = useRef<{
    id: string;
    requestId: string;
    body: string;
  } | null>(null);
  const selected = useRef<string | null>(null);
  const epoch = useRef(0);
  const token = useCallback(async () => {
    const value = await getAccessToken();
    if (!value) throw new Error('session');
    return value;
  }, [getAccessToken]);
  useEffect(() => {
    const run = ++epoch.current;
    setCurrent(null);
    setList([]);
    setCap(null);
    selected.current = null;
    setText('');
    pending.current = null;
    if (userId)
      void token()
        .then(async (value) => {
          const c = await supportApi.capabilities(value);
          const rows = await supportApi.list(value);
          if (epoch.current === run) {
            setCap(c);
            setList(rows);
          }
        })
        .catch(() => {
          if (epoch.current === run) setError(true);
        });
    return () => {
      epoch.current = run + 1;
    };
  }, [userId, token]);
  useEffect(() => {
    if (!current?.id) return;
    let active = true;
    const id = current.id;
    const controller = new AbortController();
    const refresh = () => {
      if (consentPending.current) return;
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
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [current?.id, token]);
  const choose = async (id: string) => {
    if (busy) return;
    const run = epoch.current;
    selected.current = id;
    setCurrent(null);
    setSelecting(true);
    setPreview(null);
    setPrivacyReviewed(false);
    setError(false);
    pending.current = null;
    setText('');
    try {
      const c = await supportApi.get(id, await token());
      if (epoch.current === run && selected.current === id) setCurrent(c);
    } catch {
      if (epoch.current === run) setError(true);
    } finally {
      if (epoch.current === run && selected.current === id) setSelecting(false);
    }
  };
  const send = async () => {
    if (busy || selecting || !text.trim() || (current && !current.owned))
      return;
    const run = epoch.current;
    setBusy(true);
    setError(false);
    try {
      if (!pending.current || pending.current.body !== text)
        pending.current = {
          id: selected.current ?? crypto.randomUUID(),
          requestId: crypto.randomUUID(),
          body: text,
        };
      const request = pending.current;
      selected.current = request.id;
      const v = await token();
      const c = await supportApi.submit(
        request.id,
        {
          requestId: request.requestId,
          body: request.body,
          locale,
          context: { screen, ...(mode ? { mode } : {}), version: 'web' },
        },
        v,
      );
      if (epoch.current !== run) return;
      setCurrent(c);
      setText('');
      pending.current = null;
      setList(await supportApi.list(v));
    } catch {
      if (epoch.current === run) setError(true);
    } finally {
      if (epoch.current === run) setBusy(false);
    }
  };
  const consent = async (allowed: boolean) => {
    if (!current || consentPending.current) return;
    const id = current.id;
    const before = current.comparisonAllowed;
    const run = epoch.current;
    consentPending.current = true;
    mutation.current++;
    setConsentBusy(true);
    setCurrent((value) =>
      value?.id === id ? { ...value, comparisonAllowed: allowed } : value,
    );
    try {
      const value = await supportApi.consent(id, allowed, await token());
      if (epoch.current === run && selected.current === id) setCurrent(value);
    } catch {
      if (epoch.current === run && selected.current === id) {
        setCurrent((value) =>
          value?.id === id ? { ...value, comparisonAllowed: before } : value,
        );
        setError(true);
      }
    } finally {
      mutation.current++;
      consentPending.current = false;
      setConsentBusy(false);
    }
  };
  const openAdmin = async () => {
    try {
      const v = await token();
      setAdmin(await supportApi.admin(v));
      setEvaluations(await supportApi.evaluations(v));
      setFixtures(await supportApi.fixtures(v));
      setPilotIds((await supportApi.admin(v)).settings.pilotIds.join(','));
    } catch {
      setError(true);
    }
  };
  const setStatus = async (status: SupportStatus) => {
    if (current)
      try {
        const id = current.id;
        const value = await supportApi.status(id, status, await token());
        if (selected.current === id) setCurrent(value);
        await openAdmin();
      } catch {
        setError(true);
      }
  };
  const createEvaluation = async () => {
    if (current && preview && privacyReviewed)
      try {
        await supportApi.createEvaluation(
          current.id,
          preview.hash,
          await token(),
        );
        setPreview(null);
        setPrivacyReviewed(false);
        await openAdmin();
      } catch {
        setError(true);
      }
  };
  return (
    <section className={styles.panel} aria-label={t('title')}>
      <h1>{t('title')}</h1>
      <p>{t('disclosure')}</p>
      <p>{t('retention')}</p>
      <details>
        <summary>{t('privacyTitle')}</summary>
        {(t.raw('privacyParagraphs') as string[]).map((paragraph, i) => (
          <p key={i}>{paragraph}</p>
        ))}
      </details>
      {error && (
        <p role="alert" className={styles.error}>
          {t('error')}
        </p>
      )}
      <div className={styles.actions}>
        <button
          disabled={busy}
          onClick={() => {
            setSelecting(false);
            selected.current = null;
            setCurrent(null);
            pending.current = null;
            setText('');
          }}
        >
          {t('new')}
        </button>
        {cap?.operator && (
          <button onClick={() => void openAdmin()}>{t('operator')}</button>
        )}
        {list.map((c) => (
          <button key={c.id} disabled={busy} onClick={() => void choose(c.id)}>
            {new Date(c.createdAt).toLocaleDateString(locale)} ·{' '}
            {t(`status.${c.status}`)}
          </button>
        ))}
      </div>
      {!cap ? (
        <p>{t('loading')}</p>
      ) : !cap.available ? (
        <p>{t('unavailable')}</p>
      ) : null}
      {current?.messages?.map((m) => (
        <article key={m.id} className={styles.message}>
          <p>{m.body}</p>
          {admin && (
            <>
              <small>
                {t('screen')}：{m.context.screen} · {m.context.mode ?? '—'} ·{' '}
                {m.context.version ?? '—'}
              </small>
              {m.summary && (
                <p>
                  {t('summary')}：{m.summary}
                </p>
              )}
            </>
          )}
          <small>
            {t('received')} · {new Date(m.createdAt).toLocaleString(locale)}
          </small>
          {m.answer ? (
            <p className={styles.reply}>
              {t('aiLabel')}：{m.answer}
            </p>
          ) : (
            <p className={styles.reply}>
              {t(
                m.state === 'pending' || m.state === 'running'
                  ? 'waiting'
                  : 'noAnswer',
              )}
            </p>
          )}
        </article>
      ))}
      {current && current.owned === true && (
        <label>
          <input
            type="checkbox"
            checked={current.comparisonAllowed}
            disabled={consentBusy}
            onChange={(e) => void consent(e.target.checked)}
          />
          {t('consent')}
        </label>
      )}
      {cap?.available && (!current || current.owned === true) && (
        <>
          <label htmlFor="support-text">{t('message')}</label>
          <textarea
            id="support-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={8000}
            disabled={busy || selecting}
          />
          <button
            disabled={busy || selecting || !text.trim()}
            onClick={() => void send()}
          >
            {busy ? t('sending') : t('send')}
          </button>
        </>
      )}
      {admin && (
        <section aria-label={t('operator')}>
          <h2>{t('operator')}</h2>
          <p>{t('budget', { amount: admin.estimatedYen.toFixed(2) })}</p>
          {admin.estimatedYen >= 800 && (
            <p role="alert">{t('budgetWarning')}</p>
          )}
          <div className={styles.actions}>
            <button
              onClick={() =>
                void token()
                  .then((v) =>
                    supportApi.settings(
                      { ...admin.settings, paused: !admin.settings.paused },
                      v,
                    ),
                  )
                  .then(setAdmin)
                  .catch(() => setError(true))
              }
            >
              {t(admin.settings.paused ? 'resume' : 'pause')}
            </button>
            <label>
              {t('rollout')}
              <select
                value={admin.settings.rollout}
                onChange={(e) =>
                  void token()
                    .then((v) =>
                      supportApi.settings(
                        {
                          ...admin.settings,
                          rollout: e.target.value as
                            | 'operators'
                            | 'pilot'
                            | 'all',
                        },
                        v,
                      ),
                    )
                    .then(setAdmin)
                    .catch(() => setError(true))
                }
              >
                <option value="operators">{t('operatorsOnly')}</option>
                <option value="pilot">{t('pilot')}</option>
                <option value="all">{t('all')}</option>
              </select>
            </label>
            {admin.conversations.map((c) => (
              <button
                key={c.id}
                disabled={busy}
                onClick={() => void choose(c.id)}
              >
                {c.preview || c.id.slice(0, 8)} · {t(`status.${c.status}`)}
              </button>
            ))}
          </div>
          {current && (
            <div className={styles.actions}>
              {(['unreviewed', 'planned', 'done'] as const).map((status) => (
                <button key={status} onClick={() => void setStatus(status)}>
                  {t(`status.${status}`)}
                </button>
              ))}
              <button
                disabled={!current.comparisonAllowed}
                onClick={() =>
                  void token()
                    .then((v) => supportApi.previewEvaluation(current.id, v))
                    .then((value) => {
                      if (selected.current !== current.id) return;
                      setPreview(value);
                      setPrivacyReviewed(false);
                    })
                    .catch(() => setError(true))
                }
              >
                {t('previewEvaluation')}
              </button>
            </div>
          )}
          {preview && (
            <section>
              <h3>{t('previewEvaluation')}</h3>
              <pre>
                {preview.document.input.messages
                  .map((m) => `${m.role}: ${m.content}`)
                  .join('\n\n')}
              </pre>
              <label>
                <input
                  type="checkbox"
                  checked={privacyReviewed}
                  onChange={(e) => setPrivacyReviewed(e.target.checked)}
                />
                {t('reviewPrivacy')}
              </label>
              <button
                disabled={!privacyReviewed}
                onClick={() => void createEvaluation()}
              >
                {t('createEvaluation')}
              </button>
            </section>
          )}
          <label>
            {t('pilotIds')}
            <textarea
              value={pilotIds}
              onChange={(e) => setPilotIds(e.target.value)}
            />
          </label>
          <button
            onClick={() =>
              void token()
                .then((v) =>
                  supportApi.settings(
                    {
                      ...admin.settings,
                      pilotIds: pilotIds.split(/[,\s]+/).filter(Boolean),
                    },
                    v,
                  ),
                )
                .then(setAdmin)
                .catch(() => setError(true))
            }
          >
            {t('save')}
          </button>
          <label>
            {t('provider')}
            <select
              value={admin.settings.provider}
              onChange={(e) =>
                void token()
                  .then((v) =>
                    supportApi.settings(
                      {
                        ...admin.settings,
                        provider: e.target.value as 'api' | 'local',
                      },
                      v,
                    ),
                  )
                  .then(setAdmin)
                  .catch(() => setError(true))
              }
            >
              <option value="api">API</option>
              <option value="local">Local</option>
            </select>
          </label>
          <h3>{t('fixtures')}</h3>
          <div className={styles.actions}>
            {fixtures.map((f) => (
              <button
                key={f.id}
                onClick={() =>
                  void token()
                    .then((v) => supportApi.fixture(f.id, v))
                    .then(() => openAdmin())
                    .catch(() => setError(true))
                }
              >
                {f.locale} · {f.title}
              </button>
            ))}
          </div>
          <h3>{t('evaluations')}</h3>
          <div className={styles.actions}>
            {evaluations
              .filter((e) => e.ready)
              .map((e) => (
                <button
                  key={e.id}
                  onClick={() => {
                    evaluationSelection.current = e.id;
                    setEvaluation(null);
                    setSelectedEvaluation(e);
                    setUseful('');
                    setMajorError('');
                    void token()
                      .then((v) => supportApi.artifact(e.id, v))
                      .then((value) => {
                        if (evaluationSelection.current === e.id)
                          setEvaluation(value);
                      })
                      .catch(() => setError(true));
                  }}
                >
                  {e.kind} {e.id.slice(0, 8)}
                </button>
              ))}
          </div>
          {selectedEvaluation?.kind === 'input' && (
            <button
              onClick={() =>
                void token()
                  .then((v) => supportApi.compareApi(selectedEvaluation.id, v))
                  .then(() => openAdmin())
                  .catch(() => setError(true))
              }
            >
              {t('compareApi')}
            </button>
          )}
          {selectedEvaluation?.kind === 'result' && evaluation !== null && (
            <div className={styles.actions}>
              <label>
                {t('useful')}
                <select
                  value={useful}
                  onChange={(e) => setUseful(e.target.value)}
                >
                  <option value="">—</option>
                  <option value="yes">{t('yes')}</option>
                  <option value="no">{t('no')}</option>
                </select>
              </label>
              <label>
                {t('majorError')}
                <select
                  value={majorError}
                  onChange={(e) => setMajorError(e.target.value)}
                >
                  <option value="">—</option>
                  <option value="yes">{t('yes')}</option>
                  <option value="no">{t('no')}</option>
                </select>
              </label>
              <button
                disabled={!useful || !majorError}
                onClick={() =>
                  void token()
                    .then((v) =>
                      supportApi.review(
                        selectedEvaluation.id,
                        useful === 'yes',
                        majorError === 'yes',
                        v,
                      ),
                    )
                    .then(() => openAdmin())
                    .catch(() => setError(true))
                }
              >
                {t('saveReview')}
              </button>
            </div>
          )}
          {evaluation !== null && (
            <pre>{JSON.stringify(evaluation, null, 2)}</pre>
          )}
        </section>
      )}
    </section>
  );
}
