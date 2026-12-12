/**
 * Plays two COM strategies against each other on the same deals.
 *
 *   npm run com:arena -- --deals 1000 --seed 1 --a search --b rule --time 250
 *
 * `search:1000` gives one side its own search time in milliseconds:
 *
 *   npm run com:arena -- --deals 200 --a search:1000 --b search:250
 */
import { ArenaSide, runArena } from '../src/domain/com/arena';
import { SearchComStrategy } from '../src/domain/com/search-strategy';
import { ComStrategyService } from '../src/services/com-strategy.service';

const STRATEGIES: Record<string, (timeMs: number) => ArenaSide['create']> = {
  rule: () => (s) =>
    new ComStrategyService(s.cardService, s.playService, s.blowService),
  search: (timeMs) => (s) =>
    new SearchComStrategy(
      {
        ...s,
        rollout: new ComStrategyService(
          s.cardService,
          s.playService,
          s.blowService,
        ),
      },
      { timeMs },
    ),
};

function option(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1]
    ? process.argv[index + 1]
    : fallback;
}

function side(name: string): ArenaSide {
  const [strategy, time = option('time', '250')] = name.split(':');
  const create = STRATEGIES[strategy]?.(Number(time));
  if (!create) {
    throw new Error(
      `Unknown strategy "${strategy}". Known: ${Object.keys(STRATEGIES).join(', ')}`,
    );
  }
  return { name, create };
}

const deals = Number(option('deals', '200'));
const seed = Number(option('seed', '1'));
const a = side(option('a', 'rule'));
const b = side(option('b', 'rule'));

const report = runArena(a, b, deals, seed);
console.log(`deals: ${report.deals} (redealt ${report.redeals})`);
console.table(
  report.sides.map((s) => ({
    strategy: s.name,
    'margin/round': s.marginPerRound.toFixed(3),
    declared: s.declarations,
    made: s.declarationsMade,
    'made %': s.declarations
      ? ((100 * s.declarationsMade) / s.declarations).toFixed(1)
      : '-',
    'median ms': s.decisionMsMedian.toFixed(3),
    'max ms': s.decisionMsMax.toFixed(3),
  })),
);
