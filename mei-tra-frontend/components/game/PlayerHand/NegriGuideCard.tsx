import React, { useLayoutEffect, useRef, useState } from 'react';
import { CardFace } from '@/components/game/CardFace';
import styles from './index.module.scss';

/**
 * A face-down card that keeps travelling from the middle of the hand into the
 * Negri frame it is rendered in, to show where the Negri goes.
 */
export const NegriGuideCard: React.FC<{ handCount: number }> = ({ handCount }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [from, setFrom] = useState<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const frame = ref.current?.parentElement?.getBoundingClientRect();
      const cards = ref.current?.closest('[data-player-hand]')?.querySelectorAll('[data-hand-card]');
      const start = cards?.[Math.floor(cards.length / 2)]?.getBoundingClientRect();
      if (!frame || !start) return;
      setFrom({
        x: start.left + start.width / 2 - (frame.left + frame.width / 2),
        y: start.top + start.height / 2 - (frame.top + frame.height / 2),
      });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [handCount]);

  return (
    <div
      ref={ref}
      className={styles.negriGuideCard}
      data-testid="negri-guide-card"
      aria-hidden="true"
      style={{
        '--guide-from-x': `${from?.x ?? 0}px`,
        '--guide-from-y': `${from?.y ?? 0}px`,
      } as React.CSSProperties}
    >
      <CardFace faceDown />
    </div>
  );
};
