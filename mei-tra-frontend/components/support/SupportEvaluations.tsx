'use client';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type {
  SupportEvaluation,
  SupportEvaluationFixture,
} from '@contracts/support';
import { supportApi } from '@/lib/api/support';
import styles from './SupportPanel.module.scss';

export function SupportEvaluations({
  token,
}: {
  token: () => Promise<string>;
}) {
  const t = useTranslations('support');
  const [loading, setLoading] = useState(true);
  const [fixtures, setFixtures] = useState<SupportEvaluationFixture[]>([]);
  const [items, setItems] = useState<SupportEvaluation[]>([]);
  const [fixtureKey, setFixtureKey] = useState('');
  const [selected, setSelected] = useState<SupportEvaluation | null>(null);
  const [value, setValue] = useState<unknown>(null);
  const [useful, setUseful] = useState('');
  const [major, setMajor] = useState('');
  const [busy, setBusy] = useState(false);
  const flight = useRef(false);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const alive = useRef(true);
  const chosen = useRef<string | null>(null);
  useEffect(() => {
    let active = true;
    alive.current = true;
    void token()
      .then(async (v) => {
        const [cases, rows] = await Promise.all([
          supportApi.fixtures(v),
          supportApi.evaluations(v),
        ]);
        if (active) {
          setFixtures(cases);
          setItems(rows);
          setFixtureKey(cases[0]?.id || '');
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      alive.current = false;
    };
  }, [token]);
  const act = async (action: () => Promise<void>) => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    setError(false);
    setNotice(null);
    try {
      await action();
    } catch {
      if (alive.current) setError(true);
    } finally {
      flight.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const load = async (id: string) => {
    const item = items.find((row) => row.id === id) || null;
    chosen.current = id;
    setSelected(item);
    setValue(null);
    setUseful('');
    setMajor('');
    setNotice(null);
    if (!item) return;
    await act(async () => {
      const data = await supportApi.artifact(id, await token());
      if (alive.current && chosen.current === id) setValue(data);
    });
  };
  const refresh = async () => {
    const rows = await supportApi.evaluations(await token());
    if (alive.current) setItems(rows);
  };
  const data =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  if (loading) return <p role="status">{t('loading')}</p>;
  return (
    <>
      <h2>{t('comparisonTab')}</h2>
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
      <div className={styles.settingsForm}>
        <label>
          {t('chooseFixture')}
          <select
            value={fixtureKey}
            disabled={busy}
            onChange={(e) => setFixtureKey(e.target.value)}
          >
            {fixtures.map((f) => (
              <option key={f.id} value={f.id}>
                {f.locale} · {f.title}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={busy || !fixtureKey}
          onClick={() =>
            void act(async () => {
              await supportApi.fixture(fixtureKey, await token());
              await refresh();
              if (alive.current) setNotice('evaluationSaved');
            })
          }
        >
          {t('addFixture')}
        </button>
      </div>
      <hr className={styles.divider} />
      {!items.some((item) => item.ready) ? (
        <p className={styles.empty}>{t('noEvaluations')}</p>
      ) : (
        <label className={styles.field}>
          {t('chooseEvaluation')}
          <select
            value={selected?.id || ''}
            disabled={busy}
            onChange={(e) => void load(e.target.value)}
          >
            <option value="">—</option>
            {items
              .filter((item) => item.ready)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {t(`evaluationKind.${item.kind}`)} ·{' '}
                  {item.fixtureKey || item.id.slice(0, 8)}
                </option>
              ))}
          </select>
        </label>
      )}
      {selected && data && (
        <div className={styles.evaluation}>
          {typeof data.answer === 'string' && (
            <>
              <h3>{t('aiLabel')}</h3>
              <p>{data.answer}</p>
            </>
          )}
          {typeof data.model === 'string' && (
            <p className={styles.hint}>
              {data.model}
              {typeof data.elapsedMs === 'number'
                ? ` · ${(data.elapsedMs / 1000).toFixed(1)}s`
                : ''}
            </p>
          )}
          {selected.kind === 'input' && (
            <button
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  await supportApi.compareApi(selected.id, await token());
                  await refresh();
                  if (alive.current) setNotice('evaluationSaved');
                })
              }
            >
              {t('compareApi')}
            </button>
          )}
          {selected.kind === 'result' && (
            <div className={styles.settingsForm}>
              <label>
                {t('useful')}
                <select
                  value={useful}
                  disabled={busy}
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
                  value={major}
                  disabled={busy}
                  onChange={(e) => setMajor(e.target.value)}
                >
                  <option value="">—</option>
                  <option value="yes">{t('yes')}</option>
                  <option value="no">{t('no')}</option>
                </select>
              </label>
              <button
                className={styles.primaryButton}
                disabled={busy || !useful || !major}
                onClick={() =>
                  void act(async () => {
                    await supportApi.review(
                      selected.id,
                      useful === 'yes',
                      major === 'yes',
                      await token(),
                    );
                    await refresh();
                    if (alive.current) setNotice('reviewSaved');
                  })
                }
              >
                {t('saveReview')}
              </button>
            </div>
          )}
          <details className={styles.details}>
            <summary>{t('showRaw')}</summary>
            <pre>{JSON.stringify(value, null, 2)}</pre>
          </details>
        </div>
      )}
    </>
  );
}
