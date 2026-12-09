import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { CARD_BASE_WIDTHS, fieldCrossHeight } from '@/theme/cards';

/** 座布団の原画の上面が占める割合。table-art/manifest.jsonに対応する。 */
export const FACE_HEIGHT = 0.82;
const CARD_CLEARANCE = 24;
const MIN_SIZE = Math.ceil((fieldCrossHeight(CARD_BASE_WIDTHS.field) + CARD_CLEARANCE) / FACE_HEIGHT);
const MAX_SIZE = 320;
const CHROME_WIDTH = 40;

export function computeFieldMatSize(width: number, height: number): number {
  return Math.max(0, Math.min(
    Math.max(MIN_SIZE, Math.min(MAX_SIZE, Math.round(height * 0.34))),
    Math.round(width - CHROME_WIDTH),
  ));
}

/** 狭いウィンドウでも、十字の札全体を座布団の上面に収める。 */
export function computeFieldCardWidth(matSize: number): number {
  const ratio = Math.max(0, matSize * FACE_HEIGHT - CARD_CLEARANCE) / fieldCrossHeight(CARD_BASE_WIDTHS.field);
  return CARD_BASE_WIDTHS.field * Math.min(1, ratio);
}

export function useFieldMatSize(): number {
  const { width, height } = useWindowDimensions();
  return useMemo(() => computeFieldMatSize(width, height), [width, height]);
}
