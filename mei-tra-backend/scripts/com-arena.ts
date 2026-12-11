/**
 * Plays two COM strategies against each other on the same deals.
 *
 *   npm run com:arena -- --deals 1000 --seed 1 --a rule --b rule
 */
import { ArenaSide, runArena } from '../src/domain/com/arena';
import { ComStrategyService } from '../src/services/com-strategy.service';

const STRATEGIES: Record<string, ArenaSide['create']> = {
  rule: (s) =>
    new ComStrategyService(s.cardService, s.playService, s.blowService),
};

function option(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1]
    ? process.argv[index + 1]
    : fallback;
}

function side(name: string): ArenaSide {
  const create = STRATEGIES[name];
  if (!create) {
    throw new Error(
      `Unknown strategy "${name}". Known: ${Object.keys(STRATEGIES).join(', ')}`,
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
