'use client';

import { useRef } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import styles from './EnlargeableAvatar.module.scss';

/** 押すと大きく見られるアイコン。どこを押しても閉じる。保存している画像は128pxなので、ぼやけが目立たない1.5倍の192pxで出す。 */
export function EnlargeableAvatar({ name, url }: { name: string; url: string }) {
  const t = useTranslations('publicProfile');
  const common = useTranslations('common');
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button
      type="button"
      className={styles.trigger}
      aria-label={t('enlargeAvatar', { name })}
      aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}
    >
      <Image className={styles.avatar} src={url} alt="" width={80} height={80} unoptimized />
    </button>
    <dialog
      ref={dialog}
      className={styles.viewer}
      aria-label={t('avatar', { name })}
      onClick={() => dialog.current?.close()}
    >
      <button type="button" className={styles.close} aria-label={common('close')}>×</button>
      <Image className={styles.large} src={url} alt={t('avatar', { name })} width={192} height={192} unoptimized />
    </dialog>
  </>;
}
