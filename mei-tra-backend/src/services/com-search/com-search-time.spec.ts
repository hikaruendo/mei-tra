import { searchTimeMsFor } from './com-search-time';

describe('searchTimeMsFor', () => {
  const original = process.env.COM_SEARCH_TIME_MS;
  afterEach(() => {
    if (original === undefined) delete process.env.COM_SEARCH_TIME_MS;
    else process.env.COM_SEARCH_TIME_MS = original;
  });

  it.each([undefined, '', 'abc', '0', '-5'])(
    'searches every hand for 250ms when COM_SEARCH_TIME_MS is %p',
    (value) => {
      if (value === undefined) delete process.env.COM_SEARCH_TIME_MS;
      else process.env.COM_SEARCH_TIME_MS = value;
      expect([10, 6, 5, 4, 1].map(searchTimeMsFor)).toEqual([
        250, 250, 250, 250, 250,
      ]);
    },
  );

  it('gives large hands the whole time and small hands less', () => {
    process.env.COM_SEARCH_TIME_MS = '1000';
    expect([10, 6, 5, 4, 1].map(searchTimeMsFor)).toEqual([
      1000, 1000, 500, 250, 250,
    ]);
  });

  it('stops at 1200ms and never searches longer than configured', () => {
    process.env.COM_SEARCH_TIME_MS = '5000';
    expect(searchTimeMsFor(10)).toBe(1200);
    process.env.COM_SEARCH_TIME_MS = '100';
    expect([10, 5, 1].map(searchTimeMsFor)).toEqual([100, 100, 100]);
  });
});
