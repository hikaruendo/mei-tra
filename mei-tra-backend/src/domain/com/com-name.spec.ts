import { nextComName, numberComs } from './com-name';

const com = (name: string) => ({ name, isCOM: true });
const human = (name: string) => ({ name, isCOM: false });

describe('COM names', () => {
  it('takes the lowest number that is free', () => {
    expect(nextComName([human('Hikaru')])).toBe('COM 1');
    expect(nextComName([com('COM 1'), com('COM 3')])).toBe('COM 2');
  });

  it('does not reuse the name of a person called COM 1', () => {
    expect(nextComName([human('COM 1')])).toBe('COM 2');
  });

  it('numbers the unnumbered COMs of older rooms and keeps the others', () => {
    const seats = [human('Hikaru'), com('COM'), com('COM 1'), com('COM')];
    numberComs(seats);
    expect(seats.map((seat) => seat.name)).toEqual([
      'Hikaru',
      'COM 2',
      'COM 1',
      'COM 3',
    ]);
  });

  it('separates two COMs with the same number', () => {
    const seats = [com('COM 1'), com('COM 1')];
    numberComs(seats);
    expect(seats.map((seat) => seat.name)).toEqual(['COM 1', 'COM 2']);
  });
});
