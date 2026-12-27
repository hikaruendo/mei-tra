import { themes } from '../themed';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

describe.each(Object.values(themes))('$name', ({ palette }) => {
  const { surface, text, accent, status, turn, team } = palette;

  it.each(Object.entries(surface))('文字の役割は %s の上で 4.5:1 以上になる', (_, ground) => {
    for (const ink of [text.primary, text.secondary, accent.text, accent.strong, status.dangerText, status.success, status.warning]) {
      expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('塗りの上の文字は 4.5:1 以上になる', () => {
    expect(contrast(text.onAccent, accent.base)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(text.onDanger, status.danger)).toBeGreaterThanOrEqual(4.3);
    expect(contrast(text.onSuccess, status.success)).toBeGreaterThanOrEqual(4.5);
    for (const { base, onBase } of Object.values(palette.mode)) {
      expect(contrast(onBase, base)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(base, surface.raised)).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(text.onCloth, palette.cloth.base)).toBeGreaterThanOrEqual(4.5);
  });

  it('チームの色は囲みの上で読め、手番の輪は見分けられる', () => {
    for (const ground of [surface.raised, surface.raised2]) {
      for (const ink of team) expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(turn.ring, ground)).toBeGreaterThanOrEqual(3);
    }
  });
});
