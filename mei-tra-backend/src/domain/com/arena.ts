import { BlowService } from '../../services/blow.service';
import { CardService } from '../../services/card.service';
import { ChomboService } from '../../services/chombo.service';
import type { IComStrategyService } from '../../services/interfaces/com-strategy-service.interface';
import { PlayService } from '../../services/play.service';
import { ScoreService } from '../../services/score.service';
import type { Team } from '../../types/game.types';
import { FULL_DECK } from './deck';
import { seededRandom, shuffled } from './random';
import {
  DecisionTiming,
  simulateRound,
  SimulatorServices,
} from './round-simulator';

export function createSimulatorServices(): SimulatorServices {
  const cardService = new CardService();
  const playService = new PlayService(cardService);
  return {
    cardService,
    playService,
    blowService: new BlowService(cardService),
    scoreService: new ScoreService(),
    chomboService: new ChomboService(playService),
  };
}

export interface ArenaSide {
  name: string;
  create: (services: SimulatorServices) => IComStrategyService;
}

export interface SideReport {
  name: string;
  /** Round points of this side minus the other side's, averaged per deal. */
  marginPerRound: number;
  /** The standard error of marginPerRound over the deals. */
  marginStandardError: number;
  declarations: number;
  declarationsMade: number;
  decisionMsMedian: number;
  decisionMsMax: number;
}

export interface ArenaReport {
  deals: number;
  redeals: number;
  sides: [SideReport, SideReport];
}

/**
 * Duplicate match: every deal is played twice with the sides swapped between
 * the two teams, so the luck of the cards cancels out of the margin.
 */
export function runArena(
  a: ArenaSide,
  b: ArenaSide,
  deals: number,
  seed: number,
): ArenaReport {
  const services = createSimulatorServices();
  const policies = [a.create(services), b.create(services)];
  const random = seededRandom(seed);
  const margin = [0, 0];
  const dealMargins: number[] = [];
  const declarations = [0, 0];
  const made = [0, 0];
  const timings: DecisionTiming[][] = [[], []];
  let played = 0;
  let redeals = 0;

  while (played < deals) {
    const deck = shuffled(FULL_DECK, random);
    const firstBlower = played % 4;
    const runs = [0, 1].map((aTeam) => {
      // Side index sitting in each seat: seats 0 and 2 are team 0.
      const sideAt: number[] = [0, 1, 2, 3].map((seat) =>
        seat % 2 === aTeam ? 0 : 1,
      );
      const seatTimings: DecisionTiming[] = [];
      const outcome = simulateRound(
        deck,
        firstBlower,
        sideAt.map((side) => policies[side]),
        services,
        seatTimings,
      );
      return { sideAt, outcome, seatTimings };
    });
    if (runs.some((run) => run.outcome.kind === 'redeal')) {
      redeals += 1;
      continue;
    }
    played += 1;
    const before = margin[0];
    for (const { sideAt, outcome, seatTimings } of runs) {
      if (outcome.kind !== 'played') continue;
      const teamOfSide = (side: number): Team =>
        (sideAt.indexOf(side) % 2) as Team;
      for (const side of [0, 1]) {
        const own = outcome.points[teamOfSide(side)];
        const other = outcome.points[teamOfSide(1 - side)];
        margin[side] += (own - other) / 2;
      }
      const declarerSide = sideAt[outcome.declaringTeam === 0 ? 0 : 1];
      declarations[declarerSide] += 1;
      if (
        outcome.fieldsWon[outcome.declaringTeam] >=
        outcome.declaration.numberOfPairs
      ) {
        made[declarerSide] += 1;
      }
      for (const timing of seatTimings) {
        timings[sideAt[timing.seatIndex]].push(timing);
      }
    }
    dealMargins.push(margin[0] - before);
  }
  const mean = margin[0] / deals;
  const variance =
    dealMargins.reduce((sum, m) => sum + (m - mean) ** 2, 0) /
    Math.max(1, deals - 1);
  const standardError = Math.sqrt(variance / deals);

  const report = (side: number, name: string): SideReport => {
    const ms = timings[side].map((t) => t.ms).sort((x, y) => x - y);
    return {
      name,
      marginPerRound: margin[side] / deals,
      marginStandardError: standardError,
      declarations: declarations[side],
      declarationsMade: made[side],
      decisionMsMedian: ms[Math.floor(ms.length / 2)] ?? 0,
      decisionMsMax: ms[ms.length - 1] ?? 0,
    };
  };
  return { deals, redeals, sides: [report(0, a.name), report(1, b.name)] };
}
