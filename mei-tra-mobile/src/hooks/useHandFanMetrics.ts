import { useMemo } from 'react';
import { CARD_ASPECT, CARD_BASE_WIDTHS, HAND_FAN_ROTATION_DEG } from '@/theme/cards';

const MAX_EXPOSE = 0.625;
const MIN_EXPOSE = 0.26;
const SELECTION_SLACK = 16;
const angle = HAND_FAN_ROTATION_DEG * Math.PI / 180;
/** 下端中心で回転した端の札が横へ張り出す幅。 */
const EDGE_EXTENSION = CARD_ASPECT * Math.sin(angle) - (1 - Math.cos(angle)) / 2;

export interface HandFanMetrics {
  cardWidth: number;
  cardMargin: number;
}

/** 数字とスーツの見える幅を残し、回転・選択を含む扇全体を収める。 */
export function computeHandFanMetrics(
  availableWidth: number,
  cardCount: number,
  scale = 1,
): HandFanMetrics {
  const targetWidth = CARD_BASE_WIDTHS.hand * scale;
  const usable = Math.max(0, availableWidth - SELECTION_SLACK);
  if (usable <= 0) return { cardWidth: targetWidth, cardMargin: 0 };
  if (cardCount <= 1) return { cardWidth: Math.min(targetWidth, usable), cardMargin: 0 };

  const ends = 1 + 2 * EDGE_EXTENSION;
  const cardWidth = Math.min(targetWidth, usable / (ends + (cardCount - 1) * MIN_EXPOSE));
  const expose = Math.min(MAX_EXPOSE, Math.max(MIN_EXPOSE,
    (usable / cardWidth - ends) / (cardCount - 1),
  ));
  return { cardWidth, cardMargin: -(cardWidth * (1 - expose)) / 2 };
}

export function useHandFanMetrics(availableWidth: number, cardCount: number, scale = 1): HandFanMetrics {
  return useMemo(() => computeHandFanMetrics(availableWidth, cardCount, scale), [availableWidth, cardCount, scale]);
}
