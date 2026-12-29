/**
 * Plays two COM strategies against each other on the same deals.
 *
 *   npm run com:arena -- --deals 1000 --seed 1 --a search --b rule --time 250
 *
 * `search:1000` gives one side its own search time in milliseconds:
 *
 *   npm run com:arena -- --deals 200 --a search:1000 --b search:250
 *
 * A personality's name plays the search with it: bold, trump-saver, steady,
 * whimsical. `search` has none.
 *
 *   npm run com:arena -- --deals 200 --a bold --b search
 *
 * --json prints the report as one JSON line, with each side's deal counts
 * per search, to add up runs made in parallel with different seeds.
 */
import { ArenaSide, runArena } from '../src/domain/com/arena';
import {
  COM_PERSONALITIES,
  ComPersonality,
  NO_PERSONALITY,
} from '../src/domain/com/com-personality';
import { SearchComStrategy } from '../src/domain/com/search-strategy';
import { ComStrategyService } from '../src/services/com-strategy.service';
import type { DomainPlayer, GameState } from '../src/types/game.types';

/**
 * Records into `counts` how many deals the search scored for each decision
 * made with 9 cards or more in hand; a slower search scores fewer.
 */
function searching(
  timeMs: number,
  counts: number[],
  personality: ComPersonality,
): ArenaSide['create'] {
  return (s) => {
    const strategy = new SearchComStrategy(
      {
        ...s,
        rollout: new ComStrategyService(
          s.cardService,
          s.playService,
          s.blowService,
        ),
      },
      { timeMs, personality },
    );
    strategy.choosePlayCard = (state: GameState, player: DomainPlayer) => {
      strategy.samplesScored = null;
      const early = player.hand.length >= 9;
      const { card } = strategy.choosePlay(state, player);
      if (early && strategy.samplesScored !== null) {
        counts.push(strategy.samplesScored);
      }
      return card;
    };
    return strategy;
  };
}

const STRATEGIES: Record<
  string,
  (timeMs: number, counts: number[]) => ArenaSide['create']
> = {
  rule: () => (s) =>
    new ComStrategyService(s.cardService, s.playService, s.blowService),
  search: (timeMs, counts) => searching(timeMs, counts, NO_PERSONALITY),
  ...Object.fromEntries(
    COM_PERSONALITIES.map((personality) => [
      personality.name,
      (timeMs: number, counts: number[]) =>
        searching(timeMs, counts, personality),
    ]),
  ),
};

function option(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1]
    ? process.argv[index + 1]
    : fallback;
}

function side(name: string): ArenaSide & { counts: number[] } {
  const [strategy, time = option('time', '250')] = name.split(':');
  const counts: number[] = [];
  const create = STRATEGIES[strategy]?.(Number(time), counts);
  if (!create) {
    throw new Error(
      `Unknown strategy "${strategy}". Known: ${Object.keys(STRATEGIES).join(', ')}`,
    );
  }
  return { name, create, counts };
}

const deals = Number(option('deals', '200'));
const seed = Number(option('seed', '1'));
const a = side(option('a', 'rule'));
const b = side(option('b', 'rule'));

const report = runArena(a, b, deals, seed);
const counts = [a.counts, b.counts];
if (process.argv.includes('--json')) {
  console.log(
    JSON.stringify({
      ...report,
      sides: report.sides.map((s, i) => ({ ...s, dealsPerSearch: counts[i] })),
    }),
  );
} else {
  console.log(`deals: ${report.deals} (redealt ${report.redeals})`);
  console.table(
    report.sides.map((s, i) => ({
      strategy: s.name,
      'margin/round': s.marginPerRound.toFixed(3),
      '± s.e.': s.marginStandardError.toFixed(3),
      declared: s.declarations,
      made: s.declarationsMade,
      'made %': s.declarations
        ? ((100 * s.declarationsMade) / s.declarations).toFixed(1)
        : '-',
      'median ms': s.decisionMsMedian.toFixed(3),
      'max ms': s.decisionMsMax.toFixed(3),
      'deals/search, 9+ cards': median(counts[i]),
    })),
  );
}

function median(values: number[]): string {
  if (!values.length) return '-';
  const sorted = [...values].sort((x, y) => x - y);
  return String(sorted[Math.floor(sorted.length / 2)]);
}
