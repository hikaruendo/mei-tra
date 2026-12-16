'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useSupportAccess } from '@/hooks/useSupportAccess';
import { supportApi } from '@/lib/api/support';
import { SupportDialog } from './SupportDialog';
import styles from './SupportPanel.module.scss';

export function SupportWidget() {
  const { user } = useAuth();
  const { available } = useSupportAccess();
  return available && user ? <WidgetSession key={user.id} /> : null;
}
function WidgetSession() {
  const t = useTranslations('support');
  const { getAccessToken } = useAuth();
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const [updates, setUpdates] = useState(0);
  const latestRequest = useRef(0);
  const refreshUpdates = useCallback(() => {
    const request = ++latestRequest.current;
    void getAccessToken()
      .then((token) => (token ? supportApi.updates(token) : null))
      .then((result) => {
        // An older count can arrive after a newer one; only the latest counts.
        if (result && request === latestRequest.current)
          setUpdates(result.count);
      })
      .catch(() => undefined);
  }, [getAccessToken]);
  useEffect(() => {
    if (open) return;
    refreshUpdates();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshUpdates();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [open, refreshUpdates]);
  return (
    <>
      <button
        className={styles.launcher}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          updates > 0 ? `${t('launcher')}: ${t('statusUpdated')}` : undefined
        }
        onClick={() => {
          setStarted(true);
          setOpen(true);
        }}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2V11.5A9.5 9.5 0 0 1 12 2a9 9 0 0 1 9 9.5Z" />
          <path d="M7 9h10M7 13h7" />
        </svg>
        {t('launcher')}
        {updates > 0 && <span className={styles.updateDot} aria-hidden />}
      </button>
      {started && (
        <SupportDialog
          open={open}
          onClose={() => setOpen(false)}
          hasUpdates={updates > 0}
          onUpdateSeen={refreshUpdates}
        />
      )}
    </>
  );
}
