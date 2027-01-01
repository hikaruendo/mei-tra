import { classifyCardDrop, isPointInRect } from '@meitra/game-client/drag-action';

describe('classifyCardDrop', () => {
  const noNegri = { pointer: { x: 200, y: 400 }, negriAreas: null, field: null };

  it('plays a card lifted far enough above the hand', () => {
    expect(classifyCardDrop({ deltaY: -100, ...noNegri })).toBe('play');
  });

  it('does nothing for a downward drag, which only reorders now', () => {
    expect(classifyCardDrop({ deltaY: 100, ...noNegri })).toBeNull();
  });

  it('keeps short drags available for hand reorder', () => {
    expect(classifyCardDrop({ deltaY: -20, ...noNegri })).toBeNull();
  });

  describe('while a Negri can be placed', () => {
    // A 390 x 844 phone: the Negri and the seat under it at the left of the
    // field, and a hand that starts near 650.
    const negriAreas = [
      { left: 6, top: 400, width: 32, height: 55 },
      { left: 6, top: 457, width: 110, height: 102 },
    ];
    const field = { left: 62, top: 224, width: 266, height: 264 };
    const drop = (x: number, y: number, deltaY: number, raisedBy = 34) =>
      classifyCardDrop({ deltaY, pointer: { x, y }, negriAreas, field, raisedBy });

    it('places the Negri over its area, however far the card was lifted', () => {
      expect(drop(22, 420, 0)).toBe('negri');
      expect(drop(22, 420, -300)).toBe('negri');
      expect(drop(60, 520, -200)).toBe('negri');
    });

    it('places it when the raised card is over the area but the finger is below it', () => {
      expect(drop(60, 590, -90)).toBe('negri');
      expect(drop(60, 590, -90, 0)).toBeNull();
      // A reorder along the top edge of the hand never lifts the card.
      expect(drop(60, 590, -10)).toBeNull();
    });

    it.each([
      ['right of', 150, 500],
      ['above', 40, 370],
      // The corner of the cushion next to the frame: neither is certain.
      ['on the field beside', 75, 430],
      ['below the field, short of', 200, 560],
    ])('plays nothing when let go %s the area', (_where, x, y) => {
      expect(drop(x, y, -150)).toBeNull();
    });

    it('plays a long lift short of the field only on the side away from the Negri', () => {
      expect(drop(260, 560, -170)).toBe('play');
      expect(drop(185, 560, -170)).toBeNull();
    });

    it('places nothing for a card drawn over the field just beside the seat', () => {
      expect(drop(130, 500, -180)).toBeNull();
    });

    it('still plays a card carried to the field', () => {
      expect(drop(195, 360, -320)).toBe('play');
      expect(drop(300, 500, -200)).toBe('play');
    });
  });

  it('plays as usual when nothing is laid out', () => {
    const empty = { left: 0, top: 0, width: 0, height: 0 };
    expect(classifyCardDrop({
      deltaY: -100,
      pointer: { x: 0, y: 400 },
      negriAreas: [empty],
      field: empty,
    })).toBe('play');
  });
});

describe('isPointInRect', () => {
  const rect = { left: 10, top: 100, width: 80, height: 120 };

  it('contains a point inside the rect, including its top-left edge', () => {
    expect(isPointInRect({ x: 50, y: 150 }, rect)).toBe(true);
    expect(isPointInRect({ x: 10, y: 100 }, rect)).toBe(true);
  });

  it('leaves out a point at or past the right and bottom edges', () => {
    expect(isPointInRect({ x: 90, y: 150 }, rect)).toBe(false);
    expect(isPointInRect({ x: 50, y: 220 }, rect)).toBe(false);
    expect(isPointInRect({ x: 5, y: 150 }, rect)).toBe(false);
  });

  it('never matches a missing or empty rect', () => {
    expect(isPointInRect({ x: 0, y: 0 }, null)).toBe(false);
    expect(
      isPointInRect({ x: 0, y: 0 }, { left: 0, top: 0, width: 0, height: 0 }),
    ).toBe(false);
  });
});
