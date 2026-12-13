/** Searches collected before one summary line is logged. */
const REPORT_EVERY = 50;

/** Sums up how many deals the searches scored, by the number of cards in hand. */
export class ComSearchStats {
  private readonly samples = new Map<string, number[]>();
  private searches = 0;
  private failures = 0;

  constructor(private readonly report: (summary: string) => void) {}

  recordSearch(group: string, samples: number): void {
    this.samples.set(group, [...(this.samples.get(group) ?? []), samples]);
    this.countOne();
  }

  /** A search that gave no answer in time, or whose worker stopped. */
  recordFailure(): void {
    this.failures += 1;
    this.countOne();
  }

  /** Reports what was collected since the last summary, if anything. */
  flush(): void {
    if (this.searches === 0) return;
    const groups = [...this.samples]
      .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
      .map(([group, values]) => {
        const sorted = [...values].sort((a, b) => a - b);
        const middle = sorted.length / 2;
        const median =
          (sorted[Math.ceil(middle) - 1] + sorted[Math.floor(middle)]) / 2;
        return `${group}: n=${sorted.length} median=${median} min=${sorted[0]}`;
      });
    this.report(
      `COM search deals scored in the last ${this.searches} searches ` +
        `(failed=${this.failures}) | ${groups.join(' | ')}`,
    );
    this.samples.clear();
    this.searches = 0;
    this.failures = 0;
  }

  private countOne(): void {
    this.searches += 1;
    if (this.searches >= REPORT_EVERY) this.flush();
  }
}
