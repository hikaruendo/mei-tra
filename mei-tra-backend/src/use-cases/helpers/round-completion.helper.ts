import type {
  GameOverPayload,
  NewRoundStartedPayload,
  RoundResultsPayload,
  RoundSettlement,
  UpdatePhasePayload,
} from '@contracts/game';
import { GameStateService } from '../../services/game-state.service';
import {
  IGameEventLogService,
  type LogGameEventInput,
} from '../../services/interfaces/game-event-log.service.interface';
import { IScoreService } from '../../services/interfaces/score-service.interface';
import { GameState, Team } from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';
import { Room } from '../../types/room.types';
import { GameOverInstruction } from '../interfaces/complete-field.use-case.interface';
import { GatewayEvent } from '../interfaces/gateway-event.interface';
import {
  buildOwnHandEvents,
  resolveTransportPlayers,
} from './player-resolution.helper';

export interface RoundCompletion {
  events: GatewayEvent[];
  delayedEvents?: GatewayEvent[];
  gameOver?: GameOverInstruction;
}

interface RoundEndParams {
  roomId: string;
  roomGameState: GameStateService;
  state: GameState;
  room: Room | null;
  gameEventLogService?: IGameEventLogService;
}

interface CompleteRoundParams extends RoundEndParams {
  scoreService: IScoreService;
  /** Set when a valid open ends the round: every unplayed field goes to this team. */
  remainingFieldsWinnerTeam?: Team;
}

/**
 * Scores the round for the declaring team, then either ends the game or waits
 * for the host to start the next round.
 */
export async function completeRound(
  params: CompleteRoundParams,
): Promise<RoundCompletion | null> {
  const { state, scoreService, remainingFieldsWinnerTeam } = params;
  const declaringTeam = findDeclaringTeam(state);
  if (declaringTeam == null) {
    return null;
  }

  const unplayedWonFields =
    remainingFieldsWinnerTeam === declaringTeam
      ? countRemainingFields(state)
      : 0;
  const playedFieldsWon = countWonFields(state, declaringTeam);
  const wonFields = playedFieldsWon + unplayedWonFields;
  const calculatedPoints = applyPlayPoints(
    state,
    declaringTeam,
    wonFields,
    scoreService,
  );
  const declaration = state.blowState.currentHighestDeclaration;
  const settlement: RoundSettlement = {
    roundNumber: state.roundNumber,
    kind: remainingFieldsWinnerTeam === declaringTeam ? 'open' : 'play',
    declaringTeam,
    declaredPairs: declaration?.numberOfPairs ?? 0,
    playedFieldsWon,
    awardedUnplayedFields: unplayedWonFields,
    wonFields,
    calculatedPoints,
    awardedTeam:
      calculatedPoints >= 0 ? declaringTeam : ((1 - declaringTeam) as Team),
    pointsAwarded: Math.abs(calculatedPoints),
  };
  return endRound(params, declaringTeam, settlement);
}

/** チョンボ・オープン失敗で終了するラウンド。scorePendingなら加点前に確認を待つ。 */
export function completeRoundAfterChombo(
  params: RoundEndParams,
  settlement: RoundSettlement,
): Promise<RoundCompletion> {
  return endRound(params, findDeclaringTeam(params.state), settlement);
}

async function endRound(
  { roomId, roomGameState, state, gameEventLogService }: RoundEndParams,
  declaringTeam: Team | null,
  settlement: RoundSettlement,
): Promise<RoundCompletion> {
  state.roundSettlement = settlement;
  const logVersion = state.version;
  if (!settlement.scorePending) {
    const winningTeamEntry = Object.entries(state.teamScores).find(
      ([, score]) => score.total >= state.pointsToWin,
    );
    if (winningTeamEntry) {
      const winningTeam = Number(winningTeamEntry[0]) as Team;
      state.gameOver = {
        winner: `Team ${winningTeam}`,
        winningTeam,
        finalScores: state.teamScores,
      };
    }
  }
  if (!state.gameOver) roomGameState.transitionPhase('round-end');
  await roomGameState.saveState();
  if (!settlement.scorePending) {
    for (const entry of buildRoundEndLogEntries(
      roomId,
      state,
      logVersion,
      declaringTeam,
    )) {
      await gameEventLogService?.log(entry);
    }
  }
  return buildRoundCompletion(roomId, state);
}

/** 保存済みのラウンド結果を通知と終了処理の指示へ投影する。状態は変更しない。 */
export function buildRoundCompletion(
  roomId: string,
  state: GameState,
): RoundCompletion {
  const settlement = state.roundSettlement;
  if (!settlement) throw new Error('Round settlement is missing');
  const events: GatewayEvent[] = [
    {
      scope: 'room',
      roomId,
      event: 'round-results',
      payload: {
        scores: state.teamScores,
        settlement,
      } satisfies RoundResultsPayload,
    },
  ];
  if (state.gameOver) {
    const winningTeam = state.gameOver.winningTeam;
    if (winningTeam === undefined) throw new Error('Winning team is missing');
    const payload: GameOverPayload = {
      winner: state.gameOver.winner,
      winningTeam,
      finalScores: state.gameOver.finalScores,
    };
    events.push({
      scope: 'room',
      roomId,
      event: 'game-over',
      payload: { ...payload, matchId: state.matchId ?? undefined },
    });
    return {
      events,
      gameOver: {
        winningTeam,
        teamScores: state.gameOver.finalScores,
        resetDelayMs: 5000,
      },
    };
  }
  events.push({
    scope: 'room',
    roomId,
    event: 'update-phase',
    payload: {
      phase: 'round-end',
      scores: state.teamScores,
      winner: null,
      currentTrump: null,
    } satisfies UpdatePhasePayload,
  });
  return { events };
}

/** 保存したフレームに対応する履歴。同じ版の通知復旧でも同じsequenceNoを使う。 */
export function buildRoundEndLogEntries(
  roomId: string,
  state: GameState,
  version = state.version,
  declaringTeam = findDeclaringTeam(state),
): LogGameEventInput[] {
  const entries: LogGameEventInput[] = [
    {
      roomId,
      actionType: 'round_completed',
      actorSeatId: state.blowState.currentHighestDeclaration?.seatId
        ? asSeatId(state.blowState.currentHighestDeclaration.seatId)
        : null,
      state: { ...state, version },
      actionData: {
        declaringTeam,
        highestDeclaration: state.blowState.currentHighestDeclaration,
        teamScores: state.teamScores,
        completedFields: state.playState?.fields ?? [],
      },
    },
  ];
  if (state.gameOver)
    entries.push({
      roomId,
      actionType: 'game_over',
      actorSeatId: null,
      state: { ...state, version },
      actionData: {
        winningTeam: state.gameOver.winningTeam,
        finalScores: state.gameOver.finalScores,
      },
    });
  return entries;
}

function findDeclaringTeam(state: GameState): Team | null {
  const highestDeclaration = state.blowState.currentHighestDeclaration;
  if (!highestDeclaration) {
    return null;
  }

  if (highestDeclaration.team === 0 || highestDeclaration.team === 1) {
    return highestDeclaration.team;
  }

  const player = state.players.find(
    (p) => p.seatId === highestDeclaration.seatId,
  );
  if (player) {
    return player.team;
  }

  return null;
}

function countWonFields(state: GameState, team: Team): number {
  return (
    state.playState?.fields.filter((field) => field.winnerTeam === team)
      .length || 0
  );
}

// A seat that already played into the current field holds one card fewer than
// the fields it still takes part in.
function countRemainingFields(state: GameState): number {
  const playedBySeatIds = state.playState?.currentField?.playedBySeatIds ?? [];
  // Pro mode lets the declarer place the negri after play has started. Until
  // they do, the agari they took sits in their hand without standing for a
  // field, so it would count one field too many.
  const unplacedNegriSeatId = state.playState?.negriCard
    ? null
    : (state.blowState.currentHighestDeclaration?.seatId ?? null);
  return Math.max(
    0,
    ...state.players.map(
      (player) =>
        player.hand.length +
        (playedBySeatIds.includes(player.seatId) ? 1 : 0) -
        (player.seatId === unplacedNegriSeatId ? 1 : 0),
    ),
  );
}

function applyPlayPoints(
  state: GameState,
  declaringTeam: Team,
  wonFields: number,
  scoreService: IScoreService,
): number {
  const numberOfPairs =
    state.blowState.currentHighestDeclaration?.numberOfPairs || 0;

  const playPoints = scoreService.calculatePlayPoints(numberOfPairs, wonFields);

  if (playPoints >= 0) {
    state.teamScores[declaringTeam].play += playPoints;
    state.teamScores[declaringTeam].total += playPoints;
    state.teamScoreRecords[declaringTeam] = [
      ...state.teamScoreRecords[declaringTeam],
      {
        points: playPoints,
        timestamp: new Date(),
        reason: 'Play points',
      },
    ];
    return playPoints;
  }

  const opposingTeam = (1 - declaringTeam) as Team;
  const convertedPoints = Math.abs(playPoints);
  state.teamScores[opposingTeam].play += convertedPoints;
  state.teamScores[opposingTeam].total += convertedPoints;
  state.teamScoreRecords[opposingTeam] = [
    ...state.teamScoreRecords[opposingTeam],
    {
      points: convertedPoints,
      timestamp: new Date(),
      reason: 'Play points',
    },
  ];
  return playPoints;
}

/** How long a COM host leaves the round results up before confirming them. */
export const COM_HOST_ROUND_CONFIRM_DELAY_MS = 5000;

export async function startNextRound(
  roomId: string,
  roomGameState: GameStateService,
  state: GameState,
  room: Room | null,
  gameEventLogService?: IGameEventLogService,
): Promise<GatewayEvent[]> {
  roomGameState.resetRoundState();
  roomGameState.updateState({
    roundNumber: state.roundNumber + 1,
  });

  const updatedState = roomGameState.getState();
  const nextBlowIndex =
    (state.blowState.currentBlowIndex + 1) % state.players.length;
  const nextBlowPlayer =
    updatedState.players[nextBlowIndex] ?? updatedState.players[0];

  const newPlayState = {
    currentField: {
      cards: [],
      playedBySeatIds: [],
      baseCard: '',
      dealerSeatId: asSeatId(nextBlowPlayer.seatId),
      isComplete: false,
    },
    negriCard: null,
    negriSeatId: null,
    neguri: {},
    fields: [],
    lastWinnerSeatId: null,
    openDeclared: false,
    openDeclarerSeatId: null,
    fieldCheckpoint: null,
  };

  const newBlowState = {
    currentTrump: null,
    currentHighestDeclaration: null,
    declarations: [],
    actionHistory: [],
    lastPasserSeatId: null,
    isRoundCancelled: false,
    currentBlowIndex: nextBlowIndex,
  };

  roomGameState.transitionPhase('blow');
  roomGameState.updateState({
    playState: newPlayState,
    blowState: newBlowState,
    currentSeatId: asSeatId(nextBlowPlayer.seatId),
  });

  const logVersion = roomGameState.getState().version;
  await roomGameState.saveState();
  const saved = roomGameState.getState();
  await gameEventLogService?.log(
    buildRoundResetLogEntry(roomId, saved, logVersion),
  );
  return buildNextRoundEvents(roomId, roomGameState, saved, room);
}

/** 保存済みの配札を通知する。復旧でシャッフルやラウンド更新を行わない。 */
export function buildNextRoundEvents(
  roomId: string,
  roomGameState: GameStateService,
  state: GameState,
  room: Room | null,
): GatewayEvent[] {
  const nextBlowPlayer = state.players.find(
    (player) => player.seatId === state.currentSeatId,
  );
  if (!nextBlowPlayer) throw new Error('Round starting seat is missing');
  const transportPlayers = resolveTransportPlayers(
    roomGameState,
    state.players,
    { roomPlayers: room?.players },
  );
  const newRoundPayload: NewRoundStartedPayload = {
    players: transportPlayers,
    currentTurnSeatId: asSeatId(nextBlowPlayer.seatId),
    gamePhase: 'blow',
    currentField: null,
    completedFields: [],
    negriCard: null,
    negriSeatId: null,
    revealedAgari: null,
    currentTrump: null,
    currentHighestDeclaration: null,
    blowDeclarations: [],
  };

  const updatePhasePayload: UpdatePhasePayload = {
    phase: 'blow',
    scores: state.teamScores,
    winner: nextBlowPlayer.team,
    currentTrump: null,
  };

  const events: GatewayEvent[] = [
    {
      scope: 'room',
      roomId,
      event: 'round-reset',
      payload: undefined,
    },
    {
      scope: 'room',
      roomId,
      event: 'new-round-started',
      payload: newRoundPayload,
    },
    ...buildOwnHandEvents(roomId, state.players, transportPlayers),
    {
      scope: 'room',
      roomId,
      event: 'update-turn',
      payload: nextBlowPlayer.seatId,
    },
    {
      scope: 'room',
      roomId,
      event: 'update-phase',
      payload: updatePhasePayload,
    },
  ];

  return events;
}

export function buildRoundResetLogEntry(
  roomId: string,
  state: GameState,
  version = state.version,
): LogGameEventInput {
  return {
    roomId,
    actionType: 'round_reset',
    actorSeatId: state.currentSeatId,
    state: { ...state, version },
    actionData: {
      nextDealerSeatId: state.currentSeatId,
      nextRoundNumber: state.roundNumber,
      nextBlowIndex: state.blowState.currentBlowIndex,
      startingHandsBySeatId: Object.fromEntries(
        state.players.map((player) => [player.seatId, [...player.hand]]),
      ),
    },
  };
}
