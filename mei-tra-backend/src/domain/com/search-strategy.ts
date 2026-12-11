import type { GameMode } from '@contracts/room';
import type {
  ComBlowAction,
  IComStrategyService,
} from '../../services/interfaces/com-strategy-service.interface';
import type { ICardService } from '../../services/interfaces/card-service.interface';
import type { IPlayService } from '../../services/interfaces/play-service.interface';
import type { IScoreService } from '../../services/interfaces/score-service.interface';
import type {
  DomainPlayer,
  Field,
  GameState,
  Team,
} from '../../types/game.types';
import { buildComObservation, ComObservation } from './observation';
import { Random, seededRandom } from './random';
import { playOut, remainingTricks } from './round-simulator';
import { sampleDeal, SampledDeal } from './sampler';
import {
  SolverBudgetExceeded,
  SolverTimeUp,
  solveTricks,
} from './trick-solver';

const SUITS = ['♠', '♥', '♦', '♣'];

export interface SearchDeps {
  cardService: ICardService;
  playService: IPlayService;
  scoreService: IScoreService;
  /** Plays the other seats inside each imagined deal, and the decisions search does not cover. */
  rollout: IComStrategyService;
}

export interface SearchOptions {
  /** Stop searching after this long and decide from the deals already scored. */
  timeMs: number;
  maxSamples: number;
  /** Solve exactly once this many tricks are left; play by `rollout` before that. */
  exactTricks: number;
  mode: GameMode;
  seed: number;
}

const DEFAULT_OPTIONS: SearchOptions = {
  timeMs: 250,
  maxSamples: 200,
  exactTricks: 6,
  mode: 'normal',
  seed: 1,
};

/** A play, and whether the search chose it. A forced card or a search with no deal scored in time is the rule move. */
export interface SearchedPlay {
  card: string;
  baseSuit?: string;
  searched: boolean;
}

/** One choice to compare: a card to play, and the base suit when it leads the Joker. */
interface Candidate {
  card: string | null;
  baseSuit?: string;
}

/**
 * The つよい COM. For a play or a Joker base suit it deals the unseen cards
 * many ways consistent with what this seat has seen, plays each choice out
 * in every deal, and keeps the choice with the best average round points.
 * It reads only the seat's observation, never the other hands.
 */
export class SearchComStrategy implements IComStrategyService {
  private readonly options: SearchOptions;
  private readonly random: Random;

  constructor(
    private readonly deps: SearchDeps,
    options: Partial<SearchOptions> = {},
  ) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.random = seededRandom(this.options.seed);
  }

  chooseBlowAction(state: GameState, comPlayer: DomainPlayer): ComBlowAction {
    return this.deps.rollout.chooseBlowAction(state, comPlayer);
  }

  chooseNegriCard(state: GameState, comPlayer: DomainPlayer): string {
    return this.deps.rollout.chooseNegriCard(state, comPlayer);
  }

  choosePlayCard(state: GameState, comPlayer: DomainPlayer): string {
    return this.choosePlay(state, comPlayer).card;
  }

  /** The card to play, and the base suit it was scored with when it leads the Joker. */
  choosePlay(state: GameState, comPlayer: DomainPlayer): SearchedPlay {
    const observation = buildComObservation(
      state,
      comPlayer.seatId,
      this.options.mode,
    );
    const field = observation.currentField;
    const leading = !field || field.cards.length === 0;
    const legal = this.deps.playService.getLegalPlayCards(
      observation.hand,
      leading ? null : field,
      observation.trump,
    );
    const cards = [...new Set(legal)];
    if (cards.length === 1 && !(leading && cards[0] === 'JOKER')) {
      return { card: cards[0], searched: false };
    }

    const candidates: Candidate[] = cards.flatMap((card) =>
      leading && card === 'JOKER'
        ? SUITS.map((baseSuit) => ({ card, baseSuit }))
        : [{ card }],
    );
    const best = this.best(observation, candidates);
    if (best?.card) {
      return { card: best.card, baseSuit: best.baseSuit, searched: true };
    }
    return {
      card: this.deps.rollout.choosePlayCard(state, comPlayer),
      searched: false,
    };
  }

  chooseBaseSuit(state: GameState, comPlayer: DomainPlayer): string {
    return this.searchBaseSuit(state, comPlayer).baseSuit;
  }

  /** The Joker base suit, and whether the search chose it. */
  searchBaseSuit(
    state: GameState,
    comPlayer: DomainPlayer,
  ): { baseSuit: string; searched: boolean } {
    const observation = buildComObservation(
      state,
      comPlayer.seatId,
      this.options.mode,
    );
    const candidates = SUITS.map((baseSuit) => ({ card: null, baseSuit }));
    const best = this.best(observation, candidates);
    if (best?.baseSuit) return { baseSuit: best.baseSuit, searched: true };
    return {
      baseSuit: this.deps.rollout.chooseBaseSuit(state, comPlayer),
      searched: false,
    };
  }

  /**
   * The candidate with the best total over the deals scored before the time
   * limit, or null when not one deal finished in time.
   */
  private best(
    observation: ComObservation,
    candidates: Candidate[],
  ): Candidate | null {
    const totals = candidates.map(() => 0);
    const deadline = performance.now() + this.options.timeMs;
    let scored = 0;
    try {
      for (; scored < this.options.maxSamples; scored++) {
        if (performance.now() > deadline) break;
        const deal = sampleDeal(
          observation,
          this.deps.cardService,
          this.random,
        );
        const scores = candidates.map((candidate) =>
          this.score(observation, deal, candidate, deadline),
        );
        scores.forEach((score, i) => (totals[i] += score));
      }
    } catch (error) {
      if (!(error instanceof SolverTimeUp)) throw error;
    }
    if (scored === 0) return null;
    let bestIndex = 0;
    totals.forEach((total, i) => {
      if (total > totals[bestIndex]) bestIndex = i;
    });
    return candidates[bestIndex];
  }

  /** Round points for this seat's team minus the other team's, in one deal. */
  private score(
    observation: ComObservation,
    deal: SampledDeal,
    candidate: Candidate,
    deadline: number,
  ): number {
    const world = imagineState(observation, deal);
    const field = world.playState!.currentField!;
    if (candidate.card) {
      const player = world.players.find(
        (p) => p.seatId === observation.seatId,
      )!;
      player.hand = player.hand.filter((card) => card !== candidate.card);
      field.cards.push(candidate.card);
      field.playedBySeatIds.push(player.seatId);
      if (field.cards.length === 1) field.baseCard = candidate.card;
    }
    if (candidate.baseSuit) field.baseSuit = candidate.baseSuit;

    const { playService, rollout } = this.deps;
    playOut(world, () => rollout, playService, {
      stopAtRemaining: this.options.exactTricks,
    });
    const declaration = observation.highestDeclaration!;
    const declarer = {
      numberOfPairs: declaration.numberOfPairs,
      team: observation.seats.find(
        (seat) => seat.seatId === declaration.seatId,
      )!.team,
    };
    let declarerTricks = world.playState!.fields.filter(
      (f) => f.winnerTeam === declarer.team,
    ).length;
    if (remainingTricks(world) > 0) {
      try {
        declarerTricks += this.solveRest(world, declarer.team, deadline);
      } catch (error) {
        if (!(error instanceof SolverBudgetExceeded)) throw error;
        playOut(world, () => rollout, playService);
        declarerTricks = world.playState!.fields.filter(
          (f) => f.winnerTeam === declarer.team,
        ).length;
      }
    }
    const points = this.deps.scoreService.calculatePlayPoints(
      declarer.numberOfPairs,
      declarerTricks,
    );
    return declarer.team === observation.team ? points : -points;
  }

  private solveRest(world: GameState, team: Team, deadline: number): number {
    const field = world.playState!.currentField!;
    const order = world.players.map((p) => p.seatId);
    const next =
      field.cards.length === 0
        ? field.dealerSeatId
        : order[
            (order.indexOf(
              field.playedBySeatIds[field.playedBySeatIds.length - 1],
            ) +
              1) %
              order.length
          ];
    return solveTricks(
      {
        hands: new Map(world.players.map((p) => [p.seatId, p.hand])),
        order,
        teamOf: new Map(world.players.map((p) => [p.seatId, p.team])),
        trump: world.blowState.currentTrump,
        field,
        turnSeatId: next,
      },
      team,
      this.deps,
      undefined,
      deadline,
    );
  }
}

/** A full GameState for one imagined deal, built only from the observation. */
function imagineState(
  observation: ComObservation,
  deal: SampledDeal,
): GameState {
  const field: Field = observation.currentField
    ? {
        ...observation.currentField,
        cards: [...observation.currentField.cards],
        playedBySeatIds: [...observation.currentField.playedBySeatIds],
      }
    : {
        cards: [],
        playedBySeatIds: [],
        baseCard: '',
        dealerSeatId: observation.currentSeatId!,
        isComplete: false,
      };
  return {
    players: observation.seats.map((seat) => ({
      seatId: seat.seatId,
      name: '',
      team: seat.team,
      hand: [...(deal.hands.get(seat.seatId) ?? [])],
      isPasser: false,
      isCOM: true,
    })),
    currentSeatId: observation.currentSeatId,
    gamePhase: 'play',
    deck: [],
    teamScores: {
      0: { play: 0, total: observation.teamScores[0] },
      1: { play: 0, total: observation.teamScores[1] },
    },
    teamScoreRecords: { 0: [], 1: [] },
    blowState: {
      currentTrump: observation.trump,
      currentHighestDeclaration: observation.highestDeclaration,
      declarations: observation.declarations,
      actionHistory: observation.blowActions,
      isRoundCancelled: false,
      currentBlowIndex: 0,
    },
    playState: {
      currentField: field,
      negriCard: observation.negriCard,
      negriSeatId: observation.negriSeatId,
      neguri: {},
      fields: observation.completedFields.map((f) => ({
        ...f,
        cards: [...f.cards],
      })),
      openDeclared: false,
      revealedHands: {},
    },
    roundNumber: observation.roundNumber,
    pointsToWin: observation.pointsToWin,
  };
}
