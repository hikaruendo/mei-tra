import {
  addTap,
  settleTap,
  shownPersonality,
  unsentTaps,
} from '@meitra/game-client/com-personality-taps';

const saved = [null, null, null] as const;
const tapped = addTap({}, 2, 'bold', 1);

describe('COM personality taps', () => {
  it('shows the tap over older server choices until it is answered', () => {
    expect(shownPersonality([...saved], tapped, 2)).toBe('bold');
    expect(shownPersonality([...saved], settleTap(tapped, 2, 1, 'refused'), 2)).toBeNull();
    expect(shownPersonality(undefined, tapped, 2)).toBeUndefined();
  });

  it('ignores the answer to an earlier tap', () => {
    const again = addTap(tapped, 2, 'steady', 2);
    expect(settleTap(again, 2, 1, 'refused')).toBe(again);
  });

  it('keeps an unanswered tap on screen and lists it for resending', () => {
    const lost = settleTap(tapped, 2, 1, 'unanswered');
    expect(shownPersonality([...saved], lost, 2)).toBe('bold');
    expect(unsentTaps(tapped)).toEqual([]);
    expect(unsentTaps(lost)).toEqual([{ com: 2, choice: 'bold' }]);
  });
});
