import { CARD_ASPECT, CARD_BASE_WIDTHS, HAND_FAN_ROTATION_DEG } from '@/theme/cards';
import { computeHandFanMetrics as metrics } from '../useHandFanMetrics';

/** 下端中心の回転を含む、扇の描画範囲。 */
const spanOf = ({ cardWidth: width, cardMargin }: ReturnType<typeof metrics>, count: number) => {
  if (count <= 1) return width;
  const angle = HAND_FAN_ROTATION_DEG * Math.PI / 180;
  const protrusion = width * (CARD_ASPECT * Math.sin(angle) - (1 - Math.cos(angle)) / 2);
  return width + (count - 1) * (width + 2 * cardMargin) + 2 * protrusion;
};

describe('computeHandFanMetrics', () => {
  it('uses the full phone width for readable nine- and eleven-card hands', () => {
    expect(metrics(350, 11).cardWidth).toBeGreaterThanOrEqual(74);
    expect(metrics(350, 9).cardWidth).toBeGreaterThanOrEqual(85);
  });

  it.each([280, 335, 350, 390, 704, 984])('fits rotation and selection inside %ipt', (width) => {
    for (const count of [1, 2, 5, 9, 10, 11]) {
      const m = metrics(width, count);
      expect(spanOf(m, count) + 16).toBeLessThanOrEqual(width + 0.01);
      expect(m.cardWidth).toBeGreaterThanOrEqual(60);
      expect(Math.abs(m.cardMargin)).toBeLessThanOrEqual(m.cardWidth * 0.37 + 0.01);
    }
  });

  it('caps at the large card width when there is room to spare', () => {
    expect(metrics(1200, 3).cardWidth).toBe(CARD_BASE_WIDTHS.hand);
  });

  it('shrinks only after the minimum readable exposure is reached', () => {
    expect(metrics(600, 8).cardWidth).toBeGreaterThan(metrics(160, 8).cardWidth);
  });

  it('does not overlap a single card or overflow a narrow window', () => {
    expect(metrics(300, 1).cardMargin).toBe(0);
    expect(metrics(60, 1).cardWidth).toBeLessThanOrEqual(60);
  });

  it('survives an unmeasured width', () => {
    expect(metrics(0, 5).cardWidth).toBeGreaterThan(0);
    expect(Number.isFinite(metrics(0, 5).cardMargin)).toBe(true);
  });

  it('honours the accessibility scale without overflowing', () => {
    expect(metrics(1200, 3, 1.2).cardWidth).toBeGreaterThan(metrics(1200, 3, 1).cardWidth);
    expect(spanOf(metrics(350, 11, 1.2), 11) + 16).toBeLessThanOrEqual(350.01);
  });
});
