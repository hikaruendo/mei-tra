import { ComSearchStats } from './com-search-stats';

describe('ComSearchStats', () => {
  it('sums up every 50 searches by the number of cards in hand', () => {
    const reports: string[] = [];
    const stats = new ComSearchStats((summary) => reports.push(summary));
    for (let i = 1; i <= 25; i++) stats.recordSearch('10 cards', i);
    for (let i = 0; i < 24; i++) stats.recordSearch('9 cards', 30);
    expect(reports).toEqual([]);
    stats.recordFailure();
    expect(reports).toEqual([
      'COM search deals scored in the last 50 searches (failed=1) | ' +
        '9 cards: n=24 median=30 min=30 | 10 cards: n=25 median=13 min=1',
    ]);
    stats.flush();
    expect(reports).toHaveLength(1);
  });

  it('takes the mean of the middle two as the median of an even count', () => {
    const reports: string[] = [];
    const stats = new ComSearchStats((summary) => reports.push(summary));
    stats.recordSearch('10 cards', 200);
    stats.recordSearch('10 cards', 29);
    stats.flush();
    expect(reports[0]).toContain('10 cards: n=2 median=114.5 min=29');
  });
});
