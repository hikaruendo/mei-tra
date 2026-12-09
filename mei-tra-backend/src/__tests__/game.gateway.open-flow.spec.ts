import type { Socket } from 'socket.io';
import { GameGateway } from '../game.gateway';
import { RoomGameActionQueueService } from '../services/room-game-action-queue.service';
import { asSeatId, type SeatId } from '../types/identity.types';
import { createGame } from '../use-cases/__tests__/chombo-game.fixture';

type Harness = {
  handleDeclareOpen: GameGateway['handleDeclareOpen'];
  handleReportChombo: GameGateway['handleReportChombo'];
  handleConfirmRoundResults: GameGateway['handleConfirmRoundResults'];
  declareOpenUseCase: { execute: jest.Mock };
  reportChomboUseCase: { execute: jest.Mock };
  confirmRoundResultsUseCase: { execute: jest.Mock };
  activityTracker: { recordActivity: jest.Mock };
  resolveClientRoomSeatId: jest.Mock;
  processGameOverUseCase: { execute: jest.Mock };
  spectatorGatewayEffectsService: { rejectAction: jest.Mock };
  accountActionGateService: { ensureActiveSocketActor: jest.Mock };
  roomGameActionQueueService: RoomGameActionQueueService;
  dispatchEvents: jest.Mock;
  triggerComAutoPlayAfterEvents: jest.Mock;
  roomService: {
    getRoom: jest.Mock;
    listRooms: jest.Mock;
    releaseRoomResources: jest.Mock;
  };
  roomUpdateGatewayEffectsService: { buildRoomEvents: jest.Mock };
  emitRoomsListToAll: jest.Mock;
};

function createGateway(): Harness {
  const GatewayConstructor = GameGateway as unknown as new (
    ...dependencies: object[]
  ) => GameGateway;
  const gateway = new GatewayConstructor(
    ...Array.from({ length: 31 }, () => ({})),
  ) as unknown as Harness;
  gateway.declareOpenUseCase = { execute: jest.fn() };
  gateway.reportChomboUseCase = { execute: jest.fn() };
  gateway.confirmRoundResultsUseCase = { execute: jest.fn() };
  gateway.activityTracker = { recordActivity: jest.fn() };
  gateway.resolveClientRoomSeatId = jest
    .fn()
    .mockResolvedValue(asSeatId('seat-1'));
  gateway.processGameOverUseCase = {
    execute: jest.fn().mockResolvedValue(undefined),
  };
  gateway.spectatorGatewayEffectsService = {
    rejectAction: jest.fn(() => false),
  };
  gateway.accountActionGateService = {
    ensureActiveSocketActor: jest.fn().mockResolvedValue({ allowed: true }),
  };
  gateway.roomGameActionQueueService = new RoomGameActionQueueService();
  (
    gateway as unknown as { turnMonitorService: { clearMonitor: jest.Mock } }
  ).turnMonitorService = {
    clearMonitor: jest.fn(),
  };
  (
    gateway as unknown as {
      comAutoPlayRecoveryService: { clearRoom: jest.Mock };
    }
  ).comAutoPlayRecoveryService = {
    clearRoom: jest.fn(),
  };
  gateway.dispatchEvents = jest.fn();
  gateway.triggerComAutoPlayAfterEvents = jest.fn();
  gateway.roomService = {
    getRoom: jest.fn().mockResolvedValue({ id: 'room-1', status: 'finished' }),
    listRooms: jest.fn().mockResolvedValue([]),
    releaseRoomResources: jest.fn(),
  };
  gateway.roomUpdateGatewayEffectsService = {
    buildRoomEvents: jest.fn().mockResolvedValue([]),
  };
  gateway.emitRoomsListToAll = jest.fn();
  return gateway;
}

function client() {
  return {
    id: 'socket-1',
    data: { user: { id: 'user-1' } },
    emit: jest.fn(),
  } as unknown as Socket & { emit: jest.Mock };
}

const openEvents = [
  {
    scope: 'room' as const,
    roomId: 'room-1',
    event: 'open-declared',
    payload: { declarerSeatId: asSeatId('seat-1'), hand: ['A♠'], valid: true },
  },
  {
    scope: 'room' as const,
    roomId: 'room-1',
    event: 'round-results',
    payload: { scores: {} },
  },
];

describe('GameGateway open behavior', () => {
  it('確定の保存後に応答が失われても勝敗通知と戦績更新を一度だけ実行する', async () => {
    const fixture = await createGame(['A♠', 'K♠']);
    try {
      fixture.game.getState().pointsToWin = 5;
      fixture.game.getState().playState!.chomboRoundNumber =
        fixture.game.getState().roundNumber;
      const reported = await fixture.report.execute({
        roomId: 'room-1',
        actorId: 'opponent',
        violatorSeatId: asSeatId('winner'),
        violationType: 'wrong-suit',
      });
      expect(reported.success).toBe(true);
      expect(fixture.game.getState().roundSettlement?.scorePending).toBe(true);
      expect(fixture.game.getState().gameOver).toBeFalsy();
      expect(fixture.game.getState().gamePhase).toBe('round-end');
      const persist = fixture.repository.update.getMockImplementation()!;
      fixture.repository.update.mockImplementationOnce(async (...args) => {
        await persist(...args);
        throw new Error('保存済みの応答が失われました');
      });
      const gateway = createGateway();
      gateway.resolveClientRoomSeatId.mockResolvedValue(asSeatId('winner'));
      gateway.confirmRoundResultsUseCase.execute.mockImplementation(
        (roomId: string, seatId: SeatId) =>
          fixture.confirm.execute(roomId, seatId),
      );
      expect(
        await gateway.handleConfirmRoundResults(client(), { roomId: 'room-1' }),
      ).toEqual({ success: true });
      expect(gateway.processGameOverUseCase.execute).toHaveBeenCalledTimes(1);
      expect(gateway.processGameOverUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          roomId: 'room-1',
          winningTeam: 0,
          teamScores: { 0: { play: 5, total: 5 }, 1: { play: 0, total: 0 } },
        }),
      );
      expect(gateway.dispatchEvents).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ event: 'round-results' }),
          expect.objectContaining({ event: 'game-over' }),
        ]),
      );
      expect(
        await gateway.handleConfirmRoundResults(client(), { roomId: 'room-1' }),
      ).toMatchObject({ success: false });
      expect(gateway.processGameOverUseCase.execute).toHaveBeenCalledTimes(1);
      expect(fixture.game.getState().teamScores[0].total).toBe(5);
    } finally {
      await fixture.module.close();
    }
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('broadcasts a valid open and waits for host confirmation', async () => {
    const gateway = createGateway();
    gateway.declareOpenUseCase.execute.mockResolvedValue({
      success: true,
      events: openEvents,
    });

    await gateway.handleDeclareOpen(client(), { roomId: 'room-1' });

    expect(gateway.dispatchEvents).toHaveBeenCalledWith(openEvents);
    // Auto-play is woken so a COM host can confirm; for a human host it does
    // nothing and the round waits for their button.
    expect(gateway.triggerComAutoPlayAfterEvents).toHaveBeenCalledWith(
      'room-1',
      [],
    );
    expect(gateway.processGameOverUseCase.execute).not.toHaveBeenCalled();
  });

  it('queues the host confirmation and broadcasts the next round', async () => {
    const gateway = createGateway();
    const nextRoundEvents = [
      {
        scope: 'room' as const,
        roomId: 'room-1',
        event: 'round-reset',
        payload: undefined,
      },
    ];
    gateway.confirmRoundResultsUseCase.execute.mockResolvedValue({
      success: true,
      events: nextRoundEvents,
    });

    expect(
      await gateway.handleConfirmRoundResults(client(), { roomId: 'room-1' }),
    ).toEqual({ success: true });
    expect(gateway.confirmRoundResultsUseCase.execute).toHaveBeenCalledWith(
      'room-1',
      asSeatId('seat-1'),
    );
    expect(gateway.dispatchEvents).toHaveBeenCalledWith(nextRoundEvents);
    expect(gateway.triggerComAutoPlayAfterEvents).toHaveBeenCalledWith(
      'room-1',
      nextRoundEvents,
    );
  });

  it('チョンボのホスト確認で勝利点に達した場合も終了処理を実行する', async () => {
    const gateway = createGateway();
    const gameOver = {
      winningTeam: 1,
      teamScores: { 0: { play: 0, total: 0 }, 1: { play: 5, total: 5 } },
      resetDelayMs: 5000,
    };
    const events = [
      { scope: 'room', roomId: 'room-1', event: 'game-over', payload: {} },
    ];
    gateway.confirmRoundResultsUseCase.execute.mockResolvedValue({
      success: true,
      events,
      gameOver,
    });
    expect(
      await gateway.handleConfirmRoundResults(client(), { roomId: 'room-1' }),
    ).toEqual({ success: true });
    expect(gateway.processGameOverUseCase.execute).toHaveBeenCalledWith({
      roomId: 'room-1',
      ...gameOver,
    });
    expect(gateway.dispatchEvents).toHaveBeenCalledWith(events);
    expect(gateway.triggerComAutoPlayAfterEvents).not.toHaveBeenCalled();
  });

  it('finishes the game through the game-over flow when a valid open reaches the goal', async () => {
    jest.useFakeTimers({
      doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'],
    });
    const gateway = createGateway();
    const gameOver = {
      winningTeam: 0,
      teamScores: { 0: { play: 17, total: 17 }, 1: { play: 0, total: 0 } },
      resetDelayMs: 5000,
    };
    gateway.declareOpenUseCase.execute.mockResolvedValue({
      success: true,
      events: openEvents,
      gameOver,
    });

    await gateway.handleDeclareOpen(client(), { roomId: 'room-1' });

    expect(gateway.dispatchEvents).toHaveBeenCalledWith(openEvents);
    expect(gateway.processGameOverUseCase.execute).toHaveBeenCalledWith({
      roomId: 'room-1',
      ...gameOver,
    });
    expect(gateway.triggerComAutoPlayAfterEvents).not.toHaveBeenCalled();
    jest.advanceTimersByTime(gameOver.resetDelayMs);
    expect(
      gateway.roomUpdateGatewayEffectsService.buildRoomEvents,
    ).toHaveBeenCalledWith({
      room: { id: 'room-1', status: 'finished' },
      scope: 'room',
      roomId: 'room-1',
    });
    expect(gateway.roomService.releaseRoomResources).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('wakes COM after a chombo report ends the round', async () => {
    const gateway = createGateway();
    const chomboEvents = [
      {
        scope: 'room' as const,
        roomId: 'room-1',
        event: 'chombo-resolved',
        payload: {},
      },
    ];
    gateway.reportChomboUseCase.execute.mockResolvedValue({
      success: true,
      events: chomboEvents,
      roundStoppedEarly: true,
    });

    await gateway.handleReportChombo(client(), {
      roomId: 'room-1',
      violatorSeatId: asSeatId('seat-2'),
      violationType: 'wrong-suit',
    });

    expect(gateway.dispatchEvents).toHaveBeenCalledWith(chomboEvents);
    // The round now waits in round-end; a COM host only confirms if woken.
    expect(gateway.triggerComAutoPlayAfterEvents).toHaveBeenCalledWith(
      'room-1',
      [],
    );
  });
  it('holds queued rematches until the previous completion finishes', async () => {
    const gateway = createGateway();
    let finish!: () => void;
    let entered!: () => void;
    const finalizing = new Promise<void>((resolve) => {
      entered = resolve;
    });
    gateway.processGameOverUseCase.execute.mockImplementation(() => {
      entered();
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    });
    gateway.declareOpenUseCase.execute.mockResolvedValue({
      success: true,
      events: openEvents,
      gameOver: { winningTeam: 0, teamScores: {}, resetDelayMs: 5000 },
    });
    const completed = gateway.handleDeclareOpen(client(), { roomId: 'room-1' });
    await finalizing;
    const startNext = jest.fn(async () => true);
    const rematch = gateway.roomGameActionQueueService.run('room-1', startNext);
    await Promise.resolve();
    expect(startNext).not.toHaveBeenCalled();
    finish();
    await completed;
    expect(await rematch).toBe(true);
    expect(startNext).toHaveBeenCalledTimes(1);
  });

  it('still delivers the committed result if completion statistics fail', async () => {
    const gateway = createGateway();
    gateway.processGameOverUseCase.execute.mockRejectedValue(
      new Error('stats unavailable'),
    );
    gateway.declareOpenUseCase.execute.mockResolvedValue({
      success: true,
      events: openEvents,
      gameOver: { winningTeam: 0, teamScores: {}, resetDelayMs: 5000 },
    });
    await gateway.handleDeclareOpen(client(), { roomId: 'room-1' });
    expect(gateway.dispatchEvents).toHaveBeenCalledWith(openEvents);
  });
});
