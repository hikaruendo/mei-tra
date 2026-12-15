'use client';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { SupportPanel } from './SupportPanel';
import styles from './SupportPanel.module.scss';
export function SupportDialog({
  open,
  onClose,
  hasUpdates,
  onUpdateSeen,
}: {
  open: boolean;
  onClose: () => void;
  hasUpdates?: boolean;
  onUpdateSeen?: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const t = useTranslations('support');
  const common = useTranslations('common');
  useEffect(() => {
    if (!open) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close.current();
      }
      if (event.key === 'Tab') {
        const items = Array.from(
          panel.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),summary,[tabindex="0"]',
          ) ?? [],
        ).filter(
          (item) =>
            item.getClientRects().length > 0 && !item.closest('[inert]'),
        );
        if (!items.length) {
          event.preventDefault();
          return;
        }
        const i = items.indexOf(document.activeElement as HTMLElement);
        if (event.shiftKey && i <= 0) {
          event.preventDefault();
          items[items.length - 1].focus();
        } else if (!event.shiftKey && (i < 0 || i === items.length - 1)) {
          event.preventDefault();
          items[0].focus();
        }
      }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open]);
  return createPortal(
    <div
      className={styles.overlay}
      hidden={!open}
      inert={!open}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t('title')}
        className={styles.dialog}
      >
        <button
          className={styles.closeChat}
          aria-label={common('close')}
          onClick={onClose}
        >
          ×
        </button>
        <SupportPanel
          active={open}
          hasUpdates={hasUpdates}
          onUpdateSeen={onUpdateSeen}
        />
      </div>
    </div>,
    document.body,
  );
}
