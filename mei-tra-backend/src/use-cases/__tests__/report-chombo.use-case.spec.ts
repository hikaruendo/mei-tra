import { createGame } from './chombo-game.fixture';
import type { GatewayEvent } from '../interfaces/gateway-event.interface';
import { asSeatId } from '../../types/identity.types';
import type { ChomboViolation } from '../../types/game.types';

const winner = asSeatId('winner');
const types: ChomboViolation['type'][] = [
  'negri-forget',
  'wrong-suit',
  'four-jack',
  'last-tanzen',
];

describe('Chombo report adjudication from room state', () => {
  let fixture: Awaited<ReturnType<typeof createGame>>;
  beforeEach(async () => {
    fixture = await createGame(['A♠', 'K♠']);
    const state = fixture.game.getState();
    state.playState!.chomboRoundNumber = state.roundNumber;
  });
  afterEach(async () => {
    await fixture.module.close();
  });

  function report(violationType: ChomboViolation['type']) {
    return fixture.report.execute({
      roomId: 'room-1',
      actorId: 'opponent',
      violatorSeatId: winner,
      violationType,
    });
  }
  function candidate(type: ChomboViolation['type']): ChomboViolation {
    return {
      type,
      violatorSeatId: winner,
      timestamp: 1,
      reportedBySeatId: null,
      isExpired: false,
    };
  }

  it('does not award a correct report from a service-only stale candidate', async () => {
    fixture.chombo.recordViolation(winner, 'negri-forget');
    const result = await report('negri-forget');
    expect(result.success).toBe(true);
    expect(result.events).toContainEqual(
      expect.objectContaining<Partial<GatewayEvent>>({
        event: 'chombo-resolved',
        payload: expect.objectContaining({ isCorrect: false, awardedTeam: 0 }),
      }),
    );
    expect(fixture.game.getState().teamScores).toEqual({
      0: { play: 0, total: 0 },
      1: { play: 0, total: 0 },
    });
  });

  it.each(types)('ends the round after a correct %s report', async (type) => {
    const state = fixture.game.getState();
    state.playState!.chomboViolations = [candidate(type)];
    const roundNumber = state.roundNumber;

    const result = await report(type);
    expect(result.events?.map((event) => event.event)).toEqual([
      'chombo-resolved',
      'round-results',
      'update-phase',
    ]);
    const resolved = result.events?.find(
      (event) => event.event === 'chombo-resolved',
    );
    expect(resolved?.payload).toEqual(
      expect.objectContaining({ isCorrect: true, awardedTeam: 1 }),
    );
    expect(result.delayedEvents).toBeUndefined();

    const nextState = fixture.game.getState();
    expect(nextState.gamePhase).toBe('round-end');
    expect(nextState.roundSettlement).toMatchObject({
      kind: 'chombo-correct',
      awardedTeam: 1,
      pointsAwarded: 5,
    });
    expect(nextState.roundNumber).toBe(roundNumber);
    // Only the report scores. The fields of the stopped round are not counted.
    expect(nextState.teamScores).toEqual({
      0: { play: 0, total: 0 },
      1: { play: 0, total: 0 },
    });
    expect((await report(type)).success).toBe(false);
  });

  it('ends the round after a report that found no chombo', async () => {
    const result = await report('wrong-suit');
    const resolved = result.events?.find(
      (event) => event.event === 'chombo-resolved',
    );
    expect(resolved?.payload).toEqual(
      expect.objectContaining({ isCorrect: false, awardedTeam: 0 }),
    );
    expect(result.delayedEvents).toBeUndefined();
    expect(fixture.game.getState().gamePhase).toBe('round-end');
    expect(fixture.game.getState().teamScores).toEqual({
      0: { play: 0, total: 0 },
      1: { play: 0, total: 0 },
    });
  });

  it('does not resurrect expired room candidates from the shared service', async () => {
    const stale = fixture.chombo.recordViolation(winner, 'four-jack');
    fixture.game.getState().playState!.chomboViolations = [
      { ...stale, isExpired: true },
    ];
    const result = await report('four-jack');
    expect(result.events).toContainEqual(
      expect.objectContaining<Partial<GatewayEvent>>({
        event: 'chombo-resolved',
        payload: expect.objectContaining({ isCorrect: false, awardedTeam: 0 }),
      }),
    );
  });

  it('keeps the report in the game history', async () => {
    const state = fixture.game.getState();
    state.playState!.chomboViolations = [candidate('last-tanzen')];

    await report('last-tanzen');

    const logged = fixture.loggedEvents.find(
      (event) => event.actionType === 'chombo_reported',
    );
    expect(logged?.roomId).toBe('room-1');
    expect(logged?.actorSeatId).toBe(asSeatId('opponent'));
    expect(logged?.actionData).toEqual({
      violatorSeatId: winner,
      violationType: 'last-tanzen',
      isCorrect: true,
      awardedTeam: 1,
    });
  });

  it('records a report that found no chombo too', async () => {
    await report('wrong-suit');

    const logged = fixture.loggedEvents.find(
      (event) => event.actionType === 'chombo_reported',
    );
    expect(logged?.actionData).toMatchObject({
      isCorrect: false,
      awardedTeam: 0,
    });
  });

  it('rejects a report after the room changes round', async () => {
    fixture.game.getState().roundNumber = 2;
    const result = await report('four-jack');
    expect(result.success).toBe(false);
    expect(fixture.game.getState().teamScores[0].total).toBe(0);
    expect(fixture.game.getState().teamScores[1].total).toBe(0);
  });

  it('rejects reports from normal-mode rooms', async () => {
    fixture.room.settings.gameMode = 'normal';
    const result = await report('four-jack');
    expect(result).toEqual({
      success: false,
      error: 'Chombo reports are only available in pro mode',
    });
  });

  it('rejects a same-team target before scoring', async () => {
    fixture.game
      .getState()
      .players.find((player) => player.seatId === winner)!.team = 1;
    fixture.game.getState().playState!.chomboViolations = [
      candidate('wrong-suit'),
    ];
    const result = await report('wrong-suit');
    expect(result).toEqual({
      success: false,
      error: 'You can only report the opposing team',
    });
    expect(fixture.game.getState().teamScores[0].total).toBe(0);
    expect(fixture.game.getState().teamScores[1].total).toBe(0);
  });

  it('rejects reports issued by COM', async () => {
    fixture.game
      .getState()
      .players.find((player) => player.seatId === asSeatId('opponent'))!.isCOM =
      true;
    const result = await report('four-jack');
    expect(result).toEqual({
      success: false,
      error: 'COM cannot report chombos',
    });
  });

  it('uses the room score target after the host confirms', async () => {
    const state = fixture.game.getState();
    state.pointsToWin = 12;
    state.teamScores[1].total = 7;
    state.playState!.chomboViolations = [candidate('wrong-suit')];
    const pending = await report('wrong-suit');
    expect(pending.gameOver).toBeUndefined();
    expect(fixture.game.getState().teamScores[1].total).toBe(7);
    const result = await fixture.confirm.execute('room-1', winner);
    expect(result.events).toContainEqual(
      expect.objectContaining({ event: 'game-over' }),
    );
    expect(result.gameOver).toEqual(
      expect.objectContaining({ winningTeam: 1 }),
    );
    expect(pending.delayedEvents).toBeUndefined();
    expect(fixture.game.getState().teamScores[1].total).toBe(12);
  });

  it('rejects reports once the game is over', async () => {
    const state = fixture.game.getState();
    state.gameOver = {
      winner: 'Team 1',
      winningTeam: 1,
      finalScores: state.teamScores,
    };
    state.playState!.chomboViolations = [candidate('wrong-suit')];
    const result = await report('wrong-suit');
    expect(result).toEqual({
      success: false,
      error: 'Chombo reports are only available during play',
    });
    expect(state.teamScores[1].total).toBe(0);
  });
});
