import type { BlowService } from '../../services/blow.service';
import type { CardService } from '../../services/card.service';
import type { ChomboService } from '../../services/chombo.service';
import type { IComStrategyService } from '../../services/interfaces/com-strategy-service.interface';
import type { IPlayService } from '../../services/interfaces/play-service.interface';
import type { PlayService } from '../../services/play.service';
import type { ScoreService } from '../../services/score.service';
import type {
  BlowDeclaration,
  DomainPlayer,
  GameState,
  Team,
} from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';

export interface SimulatorServices {
  cardService: CardService;
  playService: PlayService;
  blowService: BlowService;
  scoreService: ScoreService;
  chomboService: ChomboService;
}

export type RoundOutcome =
  | { kind: 'redeal'; reason: 'all-passed' | 'four-jacks' }
  | {
      kind: 'played';
      declaration: BlowDeclaration;
      declaringTeam: Team;
      fieldsWon: Record<Team, number>;
      points: Record<Team, number>;
    };

export interface DecisionTiming {
  seatIndex: number;
  kind: 'blow' | 'negri' | 'play' | 'base-suit';
  ms: number;
}

const SEAT_IDS = ['seat-0', 'seat-1', 'seat-2', 'seat-3'].map(asSeatId);

type Timed = <T>(
  seatIndex: number,
  kind: DecisionTiming['kind'],
  decide: () => T,
) => T;

/**
 * Tricks still to finish, the one in progress included. A declarer who has not
 * set the negri aside holds one card more, so one card stays unplayed.
 */
export function remainingTricks(state: GameState): number {
  const field = state.playState?.currentField;
  const inHands = state.players.reduce((sum, p) => sum + p.hand.length, 0);
  const onField = field && !field.isComplete ? field.cards.length : 0;
  return Math.floor((inHands + onField) / state.players.length);
}

/**
 * Plays the round on from the current field until `stopAtRemaining` tricks
 * are left (0 = to the end). `state.players` must be in turn order. Every
 * card is checked against the server's rules.
 */
export function playOut(
  state: GameState,
  policyAt: (seatIndex: number) => IComStrategyService,
  playService: IPlayService,
  options: { stopAtRemaining?: number; timed?: Timed } = {},
): void {
  const playState = state.playState;
  const trump = state.blowState.currentTrump;
  if (!playState || !trump) throw new Error('playOut needs the play phase');
  const players = state.players;
  const indexOf = (seatId: string) =>
    players.findIndex((player) => player.seatId === seatId);
  const timed: Timed = options.timed ?? ((_seat, _kind, decide) => decide());
  const stopAt = options.stopAtRemaining ?? 0;

  for (;;) {
    const field = playState.currentField;
    if (!field) throw new Error('playOut needs a current field');
    if (field.cards.length === players.length) {
      field.isComplete = true;
      const winner = playService.determineFieldWinner(field, players, trump);
      if (!winner) throw new Error('Field has no winner');
      playState.fields.push({
        cards: [...field.cards],
        winnerSeatId: winner.seatId,
        winnerTeam: winner.team,
        dealerSeatId: field.dealerSeatId,
      });
      playState.currentField = {
        cards: [],
        playedBySeatIds: [],
        baseCard: '',
        dealerSeatId: winner.seatId,
        isComplete: false,
      };
      continue;
    }
    const remaining = remainingTricks(state);
    if (remaining === 0 || remaining <= stopAt) return;

    const seatIndex =
      field.cards.length === 0
        ? indexOf(field.dealerSeatId)
        : (indexOf(field.playedBySeatIds[field.playedBySeatIds.length - 1]) +
            1) %
          players.length;
    const player = players[seatIndex];
    state.currentSeatId = player.seatId;
    const card = timed(seatIndex, 'play', () =>
      policyAt(seatIndex).choosePlayCard(state, player),
    );
    if (!player.hand.includes(card)) {
      throw new Error(`Seat ${seatIndex} played ${card} it does not hold`);
    }
    const error = playService.getCardPlayError(player.hand, field, trump, card);
    if (error) throw new Error(`Seat ${seatIndex} played ${card}: ${error}`);
    player.hand = player.hand.filter((held) => held !== card);
    field.cards.push(card);
    field.playedBySeatIds.push(player.seatId);
    if (field.cards.length === 1) {
      field.baseCard = card;
      if (card === 'JOKER') {
        field.baseSuit = timed(seatIndex, 'base-suit', () =>
          policyAt(seatIndex).chooseBaseSuit(state, player),
        );
      }
    }
  }
}

/**
 * Plays one round of normal mode with the same rule services the server uses,
 * without rooms, sockets or storage. Seats 0 and 2 are team 0. The COM in each
 * seat gets the full GameState, as the server gives it today.
 */
export function simulateRound(
  deck: readonly string[],
  firstBlowerIndex: number,
  policies: readonly IComStrategyService[],
  services: SimulatorServices,
  timings: DecisionTiming[] = [],
): RoundOutcome {
  const { cardService, playService, blowService, scoreService, chomboService } =
    services;
  const players: DomainPlayer[] = SEAT_IDS.map((seatId, index) => ({
    seatId,
    name: `seat ${index}`,
    team: (index % 2) as Team,
    hand: [],
    isPasser: false,
    isCOM: true,
  }));
  for (let i = 0; i < 10; i++) {
    players.forEach((player, j) => player.hand.push(deck[i * 4 + j]));
  }
  for (const player of players) {
    player.hand.sort((a, b) => cardService.compareCards(a, b));
    chomboService.checkForBrokenHand(player);
    chomboService.checkForRequiredBrokenHand(player);
  }
  if (players.some((player) => player.hasRequiredBroken)) {
    return { kind: 'redeal', reason: 'four-jacks' };
  }

  const state: GameState = {
    players,
    currentSeatId: players[firstBlowerIndex].seatId,
    gamePhase: 'blow',
    deck: [...deck],
    agari: deck[40],
    teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
    teamScoreRecords: { 0: [], 1: [] },
    blowState: {
      currentTrump: null,
      currentHighestDeclaration: null,
      declarations: [],
      actionHistory: [],
      isRoundCancelled: false,
      currentBlowIndex: firstBlowerIndex,
    },
    roundNumber: 1,
    pointsToWin: 17,
  };

  const timed: Timed = (seatIndex, kind, decide) => {
    const started = performance.now();
    const result = decide();
    timings.push({ seatIndex, kind, ms: performance.now() - started });
    return result;
  };

  for (let k = 0; k < 4; k++) {
    const seatIndex = (firstBlowerIndex + k) % 4;
    const player = players[seatIndex];
    state.currentSeatId = player.seatId;
    const action = timed(seatIndex, 'blow', () =>
      policies[seatIndex].chooseBlowAction(state, player),
    );
    if (
      action.type === 'declare' &&
      blowService.isValidDeclaration(
        action.declaration,
        state.blowState.currentHighestDeclaration,
      )
    ) {
      const declaration: BlowDeclaration = {
        seatId: player.seatId,
        team: player.team,
        ...action.declaration,
        timestamp: k,
      };
      state.blowState.declarations.push(declaration);
      state.blowState.actionHistory.push({
        type: 'declare',
        seatId: player.seatId,
        ...action.declaration,
        timestamp: k,
      });
      state.blowState.currentHighestDeclaration = declaration;
    } else {
      player.isPasser = true;
      state.blowState.actionHistory.push({
        type: 'pass',
        seatId: player.seatId,
        timestamp: k,
      });
      state.blowState.lastPasserSeatId = player.seatId;
    }
  }

  const declaration = state.blowState.currentHighestDeclaration;
  if (!declaration) return { kind: 'redeal', reason: 'all-passed' };

  const declarerIndex = SEAT_IDS.indexOf(declaration.seatId);
  const declarer = players[declarerIndex];
  declarer.hand.push(deck[40]);
  declarer.hand.sort((a, b) => cardService.compareCards(a, b));
  chomboService.checkForRequiredBrokenHand(declarer);
  if (declarer.hasRequiredBroken) {
    return { kind: 'redeal', reason: 'four-jacks' };
  }
  state.gamePhase = 'play';
  state.blowState.currentTrump = declaration.trumpType;
  state.currentSeatId = declarer.seatId;
  state.playState = {
    currentField: {
      cards: [],
      playedBySeatIds: [],
      baseCard: '',
      dealerSeatId: declarer.seatId,
      isComplete: false,
    },
    negriCard: null,
    negriSeatId: null,
    neguri: {},
    fields: [],
    openDeclared: false,
    revealedHands: {},
  };
  const playState = state.playState;

  const negri = timed(declarerIndex, 'negri', () =>
    policies[declarerIndex].chooseNegriCard(state, declarer),
  );
  if (!declarer.hand.includes(negri)) {
    throw new Error(`Seat ${declarerIndex} chose a negri it does not hold`);
  }
  declarer.hand = declarer.hand.filter((card) => card !== negri);
  playState.negriCard = negri;
  playState.negriSeatId = declarer.seatId;

  playOut(state, (seatIndex) => policies[seatIndex], playService, { timed });

  const fieldsWon: Record<Team, number> = { 0: 0, 1: 0 };
  for (const field of playState.fields) fieldsWon[field.winnerTeam] += 1;
  const declaringTeam = declarer.team;
  const playPoints = scoreService.calculatePlayPoints(
    declaration.numberOfPairs,
    fieldsWon[declaringTeam],
  );
  const points: Record<Team, number> = { 0: 0, 1: 0 };
  if (playPoints >= 0) points[declaringTeam] = playPoints;
  else points[(1 - declaringTeam) as Team] = -playPoints;

  return { kind: 'played', declaration, declaringTeam, fieldsWon, points };
}
