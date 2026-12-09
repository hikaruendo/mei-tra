import { CARD_BASE_WIDTHS, fieldCardOffsets, fieldCrossHeight } from '@/theme/cards';
import { FACE_HEIGHT, computeFieldMatSize, computeFieldCardWidth } from '../useFieldMatSize';

describe('field card layout', () => {
  it('provides reference-sized cards on an iPhone', () => {
    const mat = computeFieldMatSize(390, 844);
    expect(mat).toBeGreaterThanOrEqual(280);
    expect(computeFieldCardWidth(mat)).toBeGreaterThanOrEqual(78);
  });

  it('caps the mat on tablets', () => {
    expect(computeFieldMatSize(744, 1133)).toBe(320);
    expect(computeFieldCardWidth(320)).toBe(CARD_BASE_WIDTHS.field);
  });

  it.each([[320, 568], [375, 667], [390, 844], [430, 932], [744, 1133], [220, 568]])(
    'fits the complete card cross on the mat at %ix%i', (width, height) => {
      const mat = computeFieldMatSize(width, height);
      const card = computeFieldCardWidth(mat);
      const offsets = fieldCardOffsets(card);
      expect(mat).toBeLessThanOrEqual(width - 40);
      expect(fieldCrossHeight(card) + 16).toBeLessThanOrEqual(mat * FACE_HEIGHT + 0.01);
      expect(card + offsets.right.x - offsets.left.x).toBeLessThanOrEqual(mat * 0.96);
      expect(offsets.top.y).toBeLessThan(0);
      expect(offsets.bottom.y).toBeGreaterThan(0);
      expect(offsets.left.x).toBeLessThan(0);
      expect(offsets.right.x).toBeGreaterThan(0);
    },
  );

  it('never returns a negative size', () => {
    expect(computeFieldMatSize(20, 568)).toBe(0);
    expect(computeFieldCardWidth(0)).toBe(0);
  });
});
