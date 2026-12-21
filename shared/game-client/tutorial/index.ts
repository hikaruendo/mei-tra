import type {
  BlowActionContract,
  BlowDeclarationContract,
  CompletedFieldContract,
  FieldContract,
  PlayerContract,
  RoundSettlement,
  Team,
  TransportTeamScores,
  TrumpType,
} from '@meitra/contracts/game';
import { asSeatId, type SeatId } from '@meitra/contracts/ids';
import {
  TUTORIAL_AGARI,
  TUTORIAL_BLOW_FIRST_SEAT,
  TUTORIAL_HANDS,
  TUTORIAL_SEATS,
  TUTORIAL_STEPS,
  TUTORIAL_TEAMS,
  type TutorialAction,
  type TutorialEvent,
  type TutorialSeat,
  type TutorialStep,
} from './script';

export * from './script';

export const TUTORIAL_SELF_SEAT: TutorialSeat = 'you';

export const tutorialSeatId = (seat: TutorialSeat): SeatId =>
  asSeatId(`tutorial-${seat}`);

export const tutorialSeatOf = (seatId: string): TutorialSeat | null =>
  TUTORIAL_SEATS.find((seat) => tutorialSeatId(seat) === seatId) ?? null;

export interface TutorialTableState {
  phase: 'deal' | 'blow' | 'play' | 'round-end';
  whoseTurn: SeatId | null;
  trump: TrumpType | null;
  players: PlayerContract[];
  /** The tutorial player's own hand. */
  hand: string[];
  field: FieldContract | null;
  completedFields: CompletedFieldContract[];
  declarations: BlowDeclarationContract[];
  blowActions: BlowActionContract[];
  highestDeclaration: BlowDeclarationContract | null;
  negriCard: string | null;
  agari: string | null;
  teamScores: TransportTeamScores;
  settlement: RoundSettlement | null;
}

interface Working {
  phase: TutorialTableState['phase'];
  turn: TutorialSeat | null;
  trump: TrumpType | null;
  hands: Record<TutorialSeat, string[]>;
  passers: Set<TutorialSeat>;
  field: FieldContract | null;
  completedFields: CompletedFieldContract[];
  declarations: BlowDeclarationContract[];
  blowActions: BlowActionContract[];
  negriCard: string | null;
  agari: string | null;
  teamScores: TransportTeamScores;
  settlement: RoundSettlement | null;
  clock: number;
}

const nextSeat = (seat: TutorialSeat): TutorialSeat =>
  TUTORIAL_SEATS[(TUTORIAL_SEATS.indexOf(seat) + 1) % TUTORIAL_SEATS.length];

const emptyField = (leader: TutorialSeat): FieldContract => ({
  cards: [],
  playedBySeatIds: [],
  baseCard: '',
  dealerSeatId: tutorialSeatId(leader),
  isComplete: false,
});

const highestOf = (
  declarations: BlowDeclarationContract[],
): BlowDeclarationContract | null => declarations[declarations.length - 1] ?? null;

const initialWorking = (): Working => ({
  phase: 'deal',
  turn: null,
  trump: null,
  hands: {
    you: [...TUTORIAL_HANDS.you],
    right: [...TUTORIAL_HANDS.right],
    partner: [...TUTORIAL_HANDS.partner],
    left: [...TUTORIAL_HANDS.left],
  },
  passers: new Set(),
  field: null,
  completedFields: [],
  declarations: [],
  blowActions: [],
  negriCard: null,
  agari: null,
  teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
  settlement: null,
  clock: 0,
});

const removeCard = (hand: string[], card: string, seat: TutorialSeat) => {
  const index = hand.indexOf(card);
  if (index === -1) {
    throw new Error(`Tutorial script: ${seat} does not hold ${card}`);
  }
  hand.splice(index, 1);
};

function applyEvent(state: Working, event: TutorialEvent): void {
  state.clock += 1;
  switch (event.type) {
    case 'startBlow':
      state.phase = 'blow';
      state.turn = TUTORIAL_BLOW_FIRST_SEAT;
      return;
    case 'pass':
      state.passers.add(event.seat);
      state.blowActions.push({
        type: 'pass',
        seatId: tutorialSeatId(event.seat),
        timestamp: state.clock,
      });
      state.turn = nextSeat(event.seat);
      return;
    case 'declare': {
      const declaration: BlowDeclarationContract = {
        seatId: tutorialSeatId(event.seat),
        team: TUTORIAL_TEAMS[event.seat],
        trumpType: event.trump,
        numberOfPairs: event.pairs,
        timestamp: state.clock,
      };
      state.declarations.push(declaration);
      state.blowActions.push({
        type: 'declare',
        seatId: declaration.seatId,
        trumpType: event.trump,
        numberOfPairs: event.pairs,
        timestamp: state.clock,
      });
      state.turn = nextSeat(event.seat);
      return;
    }
    case 'startPlay': {
      const highest = highestOf(state.declarations);
      const winner = highest ? tutorialSeatOf(highest.seatId) : null;
      if (!highest || !winner) {
        throw new Error('Tutorial script: play starts without a declaration');
      }
      state.phase = 'play';
      state.trump = highest.trumpType;
      state.hands[winner].push(TUTORIAL_AGARI);
      state.agari = TUTORIAL_AGARI;
      state.turn = winner;
      state.field = emptyField(winner);
      return;
    }
    case 'negri':
      removeCard(state.hands[TUTORIAL_SELF_SEAT], event.card, TUTORIAL_SELF_SEAT);
      state.negriCard = event.card;
      return;
    case 'play': {
      const field = state.field ?? emptyField(event.seat);
      removeCard(state.hands[event.seat], event.card, event.seat);
      const isLead = field.cards.length === 0;
      const cards = [...field.cards, event.card];
      state.field = {
        ...field,
        cards,
        playedBySeatIds: [...field.playedBySeatIds, tutorialSeatId(event.seat)],
        baseCard: isLead ? event.card : field.baseCard,
        ...(isLead && event.baseSuit ? { baseSuit: event.baseSuit } : {}),
        dealerSeatId: isLead ? tutorialSeatId(event.seat) : field.dealerSeatId,
        isComplete: cards.length === TUTORIAL_SEATS.length,
      };
      state.turn = state.field.isComplete ? null : nextSeat(event.seat);
      return;
    }
    case 'collect': {
      if (!state.field?.isComplete) {
        throw new Error('Tutorial script: collected an unfinished field');
      }
      state.completedFields.push({
        cards: state.field.cards,
        winnerSeatId: tutorialSeatId(event.winner),
        winnerTeam: TUTORIAL_TEAMS[event.winner],
        dealerSeatId: state.field.dealerSeatId,
      });
      state.field = emptyField(event.winner);
      state.turn = event.winner;
      return;
    }
    case 'roundEnd': {
      const highest = highestOf(state.declarations);
      const declaringSeat = highest ? tutorialSeatOf(highest.seatId) : null;
      if (!highest || !declaringSeat) {
        throw new Error('Tutorial script: round ends without a declaration');
      }
      const declaringTeam = TUTORIAL_TEAMS[declaringSeat];
      const wonFields = state.completedFields.filter(
        (field) => field.winnerTeam === declaringTeam,
      ).length;
      const awardedTeam: Team =
        event.points >= 0 ? declaringTeam : ((1 - declaringTeam) as Team);
      const pointsAwarded = Math.abs(event.points);
      const score = state.teamScores[awardedTeam];
      state.teamScores = {
        ...state.teamScores,
        [awardedTeam]: {
          play: score.play + pointsAwarded,
          total: score.total + pointsAwarded,
        },
      };
      state.settlement = {
        roundNumber: 1,
        kind: 'play',
        declaringTeam,
        declaredPairs: highest.numberOfPairs,
        playedFieldsWon: wonFields,
        awardedUnplayedFields: 0,
        wonFields,
        calculatedPoints: event.points,
        awardedTeam,
        pointsAwarded,
      };
      state.phase = 'round-end';
      state.turn = null;
      return;
    }
  }
}

/** The event that a completed action step adds to the table. */
export function eventForAction(action: TutorialAction): TutorialEvent | null {
  switch (action.type) {
    case 'declare':
      return {
        type: 'declare',
        seat: TUTORIAL_SELF_SEAT,
        trump: action.trump,
        pairs: action.pairs,
      };
    case 'pass':
      return { type: 'pass', seat: TUTORIAL_SELF_SEAT };
    case 'negri':
      return { type: 'negri', card: action.card };
    case 'play':
      return { type: 'play', seat: TUTORIAL_SELF_SEAT, card: action.card };
    case 'confirmRound':
      return null;
  }
}

export function isExpectedAction(
  step: TutorialStep | undefined,
  action: TutorialAction,
): boolean {
  const expected = step?.expect;
  if (!expected || expected.type !== action.type) return false;
  switch (expected.type) {
    case 'declare':
      return (
        action.type === 'declare' &&
        action.trump === expected.trump &&
        action.pairs === expected.pairs
      );
    case 'negri':
    case 'play':
      return 'card' in action && action.card === expected.card;
    case 'pass':
    case 'confirmRound':
      return true;
  }
}

export interface TutorialProgress {
  stepIndex: number;
  /** How many of the current step's autoplay events have been applied. */
  autoplayed: number;
}

export const TUTORIAL_START: TutorialProgress = { stepIndex: 0, autoplayed: 0 };

export const autoplayLength = (stepIndex: number): number =>
  TUTORIAL_STEPS[stepIndex]?.autoplay?.length ?? 0;

export const isAutoplayDone = (progress: TutorialProgress): boolean =>
  progress.autoplayed >= autoplayLength(progress.stepIndex);

/** The step before, with its COM moves already played. Null on the first step. */
export function previousTutorialProgress(
  progress: TutorialProgress,
): TutorialProgress | null {
  if (progress.stepIndex === 0) return null;
  const stepIndex = progress.stepIndex - 1;
  return { stepIndex, autoplayed: autoplayLength(stepIndex) };
}

/**
 * Builds the table for a point in the script. Every step before the current
 * one is replayed in full, including the action it waited for, so the table
 * depends only on how far the player has come.
 */
export function buildTutorialTable(
  progress: TutorialProgress,
  names: Record<TutorialSeat, string>,
): TutorialTableState {
  const state = initialWorking();
  TUTORIAL_STEPS.forEach((step, index) => {
    if (index > progress.stepIndex) return;
    step.enter?.forEach((event) => applyEvent(state, event));
    const autoplay =
      index < progress.stepIndex
        ? step.autoplay ?? []
        : (step.autoplay ?? []).slice(0, progress.autoplayed);
    autoplay.forEach((event) => applyEvent(state, event));
    if (index < progress.stepIndex && step.expect) {
      const event = eventForAction(step.expect);
      if (event) applyEvent(state, event);
    }
  });

  return {
    phase: state.phase,
    whoseTurn: state.turn ? tutorialSeatId(state.turn) : null,
    trump: state.trump,
    players: TUTORIAL_SEATS.map((seat) => ({
      socketId: tutorialSeatId(seat),
      seatId: tutorialSeatId(seat),
      name: names[seat],
      team: TUTORIAL_TEAMS[seat],
      handCount: state.hands[seat].length,
      isHost: seat === TUTORIAL_SELF_SEAT,
      isCOM: seat !== TUTORIAL_SELF_SEAT,
      isPasser: state.passers.has(seat),
    })),
    hand: state.hands[TUTORIAL_SELF_SEAT],
    field: state.field,
    completedFields: state.completedFields,
    declarations: state.declarations,
    blowActions: state.blowActions,
    highestDeclaration: highestOf(state.declarations),
    negriCard: state.negriCard,
    agari: state.agari,
    teamScores: state.teamScores,
    settlement: state.settlement,
  };
}
