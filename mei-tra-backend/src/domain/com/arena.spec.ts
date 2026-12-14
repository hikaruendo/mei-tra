import { ComStrategyService } from '../../services/com-strategy.service';
import { ArenaSide, createSimulatorServices, runArena } from './arena';
import { seededRandom, shuffled } from './random';
import { FULL_DECK } from './deck';
import { simulateRound } from './round-simulator';

const rule: ArenaSide = {
  name: 'rule',
  create: (s) =>
    new ComStrategyService(s.cardService, s.playService, s.blowService),
};

describe('simulateRound', () => {
  it('plays ten fields and scores them for the declaring team', () => {
    const services = createSimulatorServices();
    const com = rule.create(services);
    const random = seededRandom(5);
    let played = 0;
    while (played < 20) {
      const outcome = simulateRound(
        shuffled(FULL_DECK, random),
        played % 4,
        [com, com, com, com],
        services,
      );
      if (outcome.kind !== 'played') continue;
      played += 1;
      expect(outcome.fieldsWon[0] + outcome.fieldsWon[1]).toBe(10);
      const won = outcome.fieldsWon[outcome.declaringTeam];
      const expected = services.scoreService.calculatePlayPoints(
        outcome.declaration.numberOfPairs,
        won,
      );
      const total = outcome.points[0] + outcome.points[1];
      expect(total).toBe(Math.abs(expected));
    }
  });
});

describe('runArena', () => {
  it('gives two copies of the same strategy a zero margin', () => {
    const report = runArena(rule, { ...rule, name: 'rule-b' }, 30, 9);
    expect(report.sides[0].marginPerRound).toBeCloseTo(0);
    expect(report.sides[1].marginPerRound).toBeCloseTo(0);
    expect(report.sides[0].declarations).toBe(report.sides[1].declarations);
    expect(report.sides[0].marginStandardError).toBe(0);
  });

  it('reports the standard error of the margin when the sides differ', () => {
    const passer: ArenaSide = {
      name: 'passer',
      create: (s) => {
        const com = new ComStrategyService(
          s.cardService,
          s.playService,
          s.blowService,
        );
        com.chooseBlowAction = () => ({ type: 'pass' });
        return com;
      },
    };
    const report = runArena(rule, passer, 30, 9);

    expect(report.sides[0].marginPerRound).toBeGreaterThan(0);
    expect(report.sides[0].marginStandardError).toBeGreaterThan(0);
    expect(report.sides[1].marginStandardError).toBe(
      report.sides[0].marginStandardError,
    );
  });
});
