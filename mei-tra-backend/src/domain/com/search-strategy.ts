import { ComPersonality, NO_PERSONALITY } from './com-personality';
import { chooseJosekiLead, holdBackTrumps, isTrumpCard } from './joseki';
import type { GameMode } from '@contracts/room';
import type {
  ComBlowAction,
  IComStrategyService,
} from '../../services/interfaces/com-strategy-service.interface';
import type { IBlowService } from '../../services/interfaces/blow-service.interface';
import type { ICardService } from '../../services/interfaces/card-service.interface';
import type { IPlayService } from '../../services/interfaces/play-service.interface';
import type { IScoreService } from '../../services/interfaces/score-service.interface';
import type {
  BlowDeclaration,
  DomainPlayer,
  Field,
  GameState,
  Team,
  TrumpType,
} from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';
import { buildComObservation, ComObservation } from './observation';
import { Random, seededRandom } from './random';
import { RolloutStrategy } from './rollout-strategy';
import { playOut, remainingTricks } from './round-simulator';
import { sampleBlowDeal, sampleDeal, SampledDeal } from './sampler';
import { chooseStrongNegri } from './strong-negri';
import {
  SolverBudgetExceeded,
  SolverTimeUp,
  solveTricks,
  TrickTable,
} from './trick-solver';

const SUITS = ['♠', '♥', '♦', '♣'];
const TRUMP_TYPES: TrumpType[] = ['zuppe', 'club', 'daiya', 'herz', 'tra'];
const PAIRS = [6, 7, 8, 9, 10];
/** Deals compared for a blow. Fewer than the minimum says too little to declare on. */
const MAX_BLOW_SAMPLES = 100;
const MIN_BLOW_SAMPLES = 10;
/**
 * Round points by which a declaration must beat leaving the partner's standing
 * one. The dealt hands make a partner weaker than one that really declared.
 */
const PARTNER_RAISE_MARGIN = 1;
/**
 * The search declares ノートラ only on a hand with this many of the Joker, aces,
 * and kings with a second card of their suit. Its dealt hands seldom give an
 * opponent the long, strong suit a real declaration shows, so on weaker hands
 * the search expects ノートラ to make where it fails.
 */
const MIN_TRA_TOP_CARDS = 4;

export interface SearchDeps {
  blowService: IBlowService;
  cardService: ICardService;
  playService: IPlayService;
  scoreService: IScoreService;
  /** The ふつう COM: plays out the deals a blow imagines, and makes the decisions search does not cover. */
  rollout: IComStrategyService;
}

export interface SearchOptions {
  /** Stop searching after this long and decide from the deals already scored. */
  timeMs: number;
  maxSamples: number;
  /** In a play search, solve exactly once this many tricks are left; play by `RolloutStrategy` before that. */
  exactTricks: number;
  mode: GameMode;
  seed: number;
  personality: ComPersonality;
}

const DEFAULT_OPTIONS: SearchOptions = {
  timeMs: 250,
  maxSamples: 200,
  exactTricks: 6,
  mode: 'normal',
  seed: 1,
  personality: NO_PERSONALITY,
};

/** A play, and whether the search chose it. A forced card or a search with no deal scored in time is the rule move. */
export interface SearchedPlay {
  card: string;
  baseSuit?: string;
  searched: boolean;
}

/** A blow action, and whether the search chose it. */
export interface SearchedBlow {
  action: ComBlowAction;
  searched: boolean;
}

/** One choice to compare: a card to play, and the base suit when it leads the Joker. */
interface Candidate {
  card: string | null;
  baseSuit?: string;
}

/**
 * The つよい COM. For a blow, a play or a Joker base suit it deals the unseen
 * cards many ways consistent with what this seat has seen, plays each choice
 * out in every deal, and keeps the choice with the best average round points.
 * It reads only the seat's observation, never the other hands.
 */
export class SearchComStrategy implements IComStrategyService {
  private readonly options: SearchOptions;
  private readonly random: Random;
  private readonly playRollout: RolloutStrategy;
  /** Deals the last search scored; null when no decision needed a search. */
  samplesScored: number | null = null;

  constructor(
    private readonly deps: SearchDeps,
    options: Partial<SearchOptions> = {},
  ) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.random = seededRandom(this.options.seed);
    this.playRollout = new RolloutStrategy(
      deps.rollout,
      deps.cardService,
      deps.playService,
      this.options.mode,
    );
  }

  chooseBlowAction(state: GameState, comPlayer: DomainPlayer): ComBlowAction {
    return this.chooseBlow(state, comPlayer).action;
  }

  /**
   * Compares passing with the lowest declaration of up to 10 pairs each trump
   * still allows, as if every later seat passed. Passing scores the standing
   * declaration, or nothing when there is none. A partner's declaration is
   * raised only by a clear margin, whatever the personality.
   */
  chooseBlow(state: GameState, comPlayer: DomainPlayer): SearchedBlow {
    const ruleAction = this.deps.rollout.chooseBlowAction(state, comPlayer);
    if (
      ruleAction.type === 'skip' ||
      comPlayer.hasBroken ||
      comPlayer.hasRequiredBroken
    ) {
      return { action: ruleAction, searched: false };
    }

    const observation = buildComObservation(
      state,
      comPlayer.seatId,
      this.options.mode,
    );
    const standing = observation.highestDeclaration;
    const partnerStands =
      standing !== null &&
      teamOf(observation, standing.seatId) === observation.team;
    const { pairLevels, declareBonus, raiseBonus, blowCloseness } =
      partnerStands ? NO_PERSONALITY : this.options.personality;
    const declarations = TRUMP_TYPES.flatMap((trumpType) => {
      if (trumpType === 'tra' && !this.holdsTraTopCards(observation.hand)) {
        return [];
      }
      return PAIRS.filter((pairs) =>
        this.deps.blowService.isValidDeclaration(
          { trumpType, numberOfPairs: pairs },
          standing,
        ),
      )
        .slice(0, pairLevels)
        .map((numberOfPairs, raise) => ({
          declaration: { trumpType, numberOfPairs },
          bonus: declareBonus + raise * raiseBonus,
        }));
    });
    if (declarations.length === 0) {
      return { action: { type: 'pass' }, searched: false };
    }
    const candidates: { action: ComBlowAction; bonus: number }[] = [
      { action: { type: 'pass' }, bonus: 0 },
      ...declarations.map(({ declaration, bonus }) => ({
        action: { type: 'declare' as const, declaration },
        bonus,
      })),
    ];
    const passBonus = partnerStands ? PARTNER_RAISE_MARGIN : 0;
    const max = Math.min(MAX_BLOW_SAMPLES, this.options.maxSamples);
    const best = this.best(
      candidates,
      () => ({
        deal: sampleBlowDeal(observation, this.deps.cardService, this.random),
        tricks: new Map<TrumpType, number>(),
      }),
      ({ deal, tricks }, { action, bonus }) => {
        if (action.type !== 'declare') {
          return standing
            ? this.scoreDeclaration(observation, deal, standing) + passBonus
            : 0;
        }
        const declaration = {
          ...action.declaration,
          seatId: observation.seatId,
          timestamp: 0,
        };
        // Played out once per trump, at its lowest number of pairs, so more
        // numbers to compare take no more time.
        const { trumpType } = declaration;
        const won =
          tricks.get(trumpType) ??
          this.declarerTricks(observation, deal, declaration);
        tricks.set(trumpType, won);
        return this.roundPoints(observation, declaration, won) + bonus;
      },
      { min: Math.min(MIN_BLOW_SAMPLES, max), max },
      { closeness: blowCloseness },
    );
    return best
      ? { action: best.action, searched: true }
      : { action: ruleAction, searched: false };
  }

  private holdsTraTopCards(hand: string[]): boolean {
    const topCards = hand.filter((card) => {
      if (card === 'JOKER' || card.startsWith('A')) return true;
      if (!card.startsWith('K')) return false;
      const suit = card.slice(1);
      return hand.some((other) => other !== card && other.endsWith(suit));
    });
    return topCards.length >= MIN_TRA_TOP_CARDS;
  }

  chooseNegriCard(state: GameState, comPlayer: DomainPlayer): string {
    return chooseStrongNegri(
      state,
      comPlayer,
      this.deps.rollout,
      this.deps.cardService,
    );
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
    let cards = [...new Set(legal)];
    if (cards.length === 1 && !(leading && cards[0] === 'JOKER')) {
      return { card: cards[0], searched: false };
    }
    if (leading) {
      const joseki = chooseJosekiLead(
        state,
        comPlayer,
        cards,
        this.deps.cardService,
        this.options.mode,
      );
      if (joseki && !this.skipsJoseki(joseki, observation.trump)) {
        return { card: joseki, searched: false };
      }
      cards = holdBackTrumps(
        state,
        comPlayer,
        cards,
        this.deps.cardService,
        this.options.mode,
      );
      if (cards.length === 1 && cards[0] !== 'JOKER') {
        return { card: cards[0], searched: false };
      }
    }

    // Equal scores go to the first candidate: when following, that is the lowest card.
    if (!leading) {
      const trump = observation.trump;
      const strength = (card: string) =>
        card === 'JOKER'
          ? Infinity
          : this.deps.cardService.getCardStrength(
              card,
              this.deps.cardService.getCardSuit(card, trump),
              trump,
            );
      cards.sort((a, b) => strength(a) - strength(b));
    }
    const candidates: Candidate[] = cards.flatMap((card) =>
      leading && card === 'JOKER'
        ? SUITS.map((baseSuit) => ({ card, baseSuit }))
        : [{ card }],
    );
    // A lead keeps the Joker, and a follow keeps the stronger cards, unless the
    // search finds spending them best: an equal score hides the waste.
    const best = this.bestPlay(
      observation,
      candidates,
      (index, bestIndex) =>
        leading ? candidates[index].card !== 'JOKER' : index < bestIndex,
      leading ? this.options.personality.keepTrumpBonus : 0,
    );
    if (best?.card) {
      return { card: best.card, baseSuit: best.baseSuit, searched: true };
    }
    return {
      card: this.deps.rollout.choosePlayCard(state, comPlayer),
      searched: false,
    };
  }

  private skipsJoseki(joseki: string, trump: TrumpType | null): boolean {
    const { trumpDrawSkip, josekiSkip } = this.options.personality;
    const drawsTrumps = isTrumpCard(joseki, trump, this.deps.cardService);
    return this.random() < (drawsTrumps ? trumpDrawSkip : josekiSkip);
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
    const best = this.bestPlay(observation, candidates, () => true);
    if (best?.baseSuit) return { baseSuit: best.baseSuit, searched: true };
    return {
      baseSuit: this.deps.rollout.chooseBaseSuit(state, comPlayer),
      searched: false,
    };
  }

  private bestPlay(
    observation: ComObservation,
    candidates: Candidate[],
    mayReplace: (index: number, bestIndex: number) => boolean,
    keepTrumpBonus = 0,
  ): Candidate | null {
    const bonusFor = ({ card }: Candidate) =>
      card &&
      card !== 'JOKER' &&
      !isTrumpCard(card, observation.trump, this.deps.cardService)
        ? keepTrumpBonus
        : 0;
    return this.best(
      candidates,
      () => ({
        deal: sampleDeal(observation, this.deps.cardService, this.random),
        solved: new TrickTable(),
      }),
      ({ deal, solved }, candidate, deadline) =>
        this.score(observation, deal, candidate, deadline, solved) +
        bonusFor(candidate),
      { min: 1, max: this.options.maxSamples },
      { closeness: this.options.personality.playCloseness, mayReplace },
    );
  }

  /**
   * The candidate with the best total over the deals scored before the time
   * limit, or null when fewer than `samples.min` deals finished in time. When
   * others average within `closeness` of the best and may replace it, one of
   * them all is drawn at random.
   */
  private best<T, Sample>(
    candidates: T[],
    sample: () => Sample,
    score: (sample: Sample, candidate: T, deadline: number) => number,
    samples: { min: number; max: number },
    {
      closeness,
      mayReplace = () => true,
    }: {
      closeness: number;
      mayReplace?: (index: number, bestIndex: number) => boolean;
    },
  ): T | null {
    const totals = candidates.map(() => 0);
    const deadline = performance.now() + this.options.timeMs;
    let scored = 0;
    try {
      for (; scored < samples.max; scored++) {
        if (performance.now() > deadline) break;
        const sampled = sample();
        const scores = candidates.map((candidate) =>
          score(sampled, candidate, deadline),
        );
        scores.forEach((score, i) => (totals[i] += score));
      }
    } catch (error) {
      if (!(error instanceof SolverTimeUp)) throw error;
    }
    this.samplesScored = scored;
    if (scored < samples.min) return null;
    let bestIndex = 0;
    totals.forEach((total, i) => {
      if (total > totals[bestIndex]) bestIndex = i;
    });
    if (closeness <= 0) return candidates[bestIndex];
    const close = candidates.filter(
      (_, i) =>
        i === bestIndex ||
        (mayReplace(i, bestIndex) &&
          (totals[bestIndex] - totals[i]) / scored <= closeness),
    );
    return close[Math.floor(this.random() * close.length)];
  }

  /**
   * Round points for this seat's team minus the other team's when the
   * declaration stands: its seat takes the agari, sets a negri aside, and the
   * rule COM plays all four seats to the end.
   */
  private scoreDeclaration(
    observation: ComObservation,
    deal: SampledDeal,
    declaration: BlowDeclaration,
  ): number {
    return this.roundPoints(
      observation,
      declaration,
      this.declarerTricks(observation, deal, declaration),
    );
  }

  /** Tricks the declaring team wins in one deal. */
  private declarerTricks(
    observation: ComObservation,
    deal: SampledDeal,
    declaration: BlowDeclaration,
  ): number {
    const world = imagineState(
      {
        ...observation,
        trump: declaration.trumpType,
        highestDeclaration: declaration,
        currentSeatId: declaration.seatId,
        currentField: null,
        completedFields: [],
        negriSeatId: declaration.seatId,
        negriCard: null,
      },
      deal,
    );
    const declarer = world.players.find(
      (player) => player.seatId === declaration.seatId,
    )!;
    declarer.hand.push(...deal.deadCards);
    const negri = this.chooseNegriCard(world, declarer);
    declarer.hand = declarer.hand.filter((card) => card !== negri);
    world.playState!.negriCard = negri;

    playOut(world, () => this.deps.rollout, this.deps.playService);
    return tricksWon(world, declarer.team);
  }

  /** Round points for this seat's team minus the other team's. */
  private roundPoints(
    observation: ComObservation,
    declaration: BlowDeclaration,
    declarerTricks: number,
  ): number {
    const points = this.deps.scoreService.calculatePlayPoints(
      declaration.numberOfPairs,
      declarerTricks,
    );
    return teamOf(observation, declaration.seatId) === observation.team
      ? points
      : -points;
  }

  /** Round points for this seat's team minus the other team's, in one deal. */
  private score(
    observation: ComObservation,
    deal: SampledDeal,
    candidate: Candidate,
    deadline: number,
    solved: TrickTable,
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

    const { playService } = this.deps;
    playOut(world, () => this.playRollout, playService, {
      stopAtRemaining: this.options.exactTricks,
    });
    const declaration = observation.highestDeclaration!;
    const declaringTeam = teamOf(observation, declaration.seatId);
    let declarerTricks = tricksWon(world, declaringTeam);
    if (remainingTricks(world) > 0) {
      try {
        declarerTricks += this.solveRest(
          world,
          declaringTeam,
          deadline,
          solved,
        );
      } catch (error) {
        if (!(error instanceof SolverBudgetExceeded)) throw error;
        playOut(world, () => this.playRollout, playService);
        declarerTricks = tricksWon(world, declaringTeam);
      }
    }
    return this.roundPoints(observation, declaration, declarerTricks);
  }

  private solveRest(
    world: GameState,
    team: Team,
    deadline: number,
    solved: TrickTable,
  ): number {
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
      { deadline, table: solved },
    );
  }
}

function teamOf(observation: ComObservation, seatId: SeatId): Team {
  return observation.seats.find((seat) => seat.seatId === seatId)!.team;
}

function tricksWon(world: GameState, team: Team): number {
  return world.playState!.fields.filter((field) => field.winnerTeam === team)
    .length;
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
