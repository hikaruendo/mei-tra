import { classifyCardDrop, isPointInRect, NEGRI_MOUSE_SLOP_PX, NEGRI_TOUCH_SLOP_PX } from '@meitra/game-client/drag-action';

describe('classifyCardDrop', () => {
  const noNegri = { pointer: { x: 200, y: 400 }, negriArea: null, field: null };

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
    // A 390 x 844 phone: the frame is under the player's seat at the left, below
    // the field and just above the hand, which starts near 650.
    const negriArea = { left: 11, top: 563, width: 32, height: 56 };
    const field = { left: 62, top: 224, width: 266, height: 264 };
    const drop = (x: number, y: number, deltaY: number, raisedBy = 34) =>
      classifyCardDrop({
        deltaY,
        pointer: { x, y },
        negriArea,
        field,
        raisedBy,
        negriSlop: NEGRI_TOUCH_SLOP_PX,
      });

    it('places the Negri over its area, however far the card was lifted', () => {
      expect(drop(27, 590, -5)).toBe('negri');
      expect(drop(27, 590, -150)).toBe('negri');
      expect(drop(60, 590, -100)).toBe('negri');
    });

    it('places it when the raised card is over the area but the finger is below it', () => {
      expect(drop(40, 645, -60)).toBe('negri');
      expect(drop(40, 645, -60, 0)).toBeNull();
      // A reorder at the left end of the hand barely lifts the card.
      expect(drop(30, 645, -30)).toBeNull();
    });

    it('leaves a card that only just overshoots the hand with a mouse', () => {
      const mouse = (x: number) =>
        classifyCardDrop({
          deltaY: 0,
          pointer: { x, y: 590 },
          negriArea,
          field,
          negriSlop: NEGRI_MOUSE_SLOP_PX,
        });
      expect(mouse(40)).toBeNull();
      expect(mouse(27)).toBe('negri');
    });

    it.each([
      ['right of', 80, 590],
      ['above', 27, 530],
      ['left of the field, above', 40, 400],
      ['below the field, short of', 180, 560],
    ])('plays nothing when let go %s the area', (_where, x, y) => {
      expect(drop(x, y, -150)).toBeNull();
    });

    it('plays a long lift short of the field only on the side away from the Negri', () => {
      expect(drop(260, 560, -170)).toBe('play');
      expect(drop(185, 560, -170)).toBeNull();
    });

    it('still plays a card carried to the field', () => {
      expect(drop(195, 360, -320)).toBe('play');
      expect(drop(80, 460, -230)).toBe('play');
      expect(drop(300, 500, -200)).toBe('play');
    });
  });

  it('plays as usual when nothing is laid out', () => {
    const empty = { left: 0, top: 0, width: 0, height: 0 };
    expect(classifyCardDrop({
      deltaY: -100,
      pointer: { x: 0, y: 400 },
      negriArea: empty,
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
