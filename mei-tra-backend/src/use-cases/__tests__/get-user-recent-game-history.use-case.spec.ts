import { GetUserRecentGameHistoryUseCase } from '../get-user-recent-game-history.use-case';
import { IRoomRepository } from '../../repositories/interfaces/room.repository.interface';
import { IGameEventLogService } from '../../services/interfaces/game-event-log.service.interface';
import type { GameHistorySummary } from '../../types/game-history.types';

const summary = (
  overrides: Partial<GameHistorySummary> = {},
): GameHistorySummary => ({
  roomId: 'room-1',
  totalEntries: 12,
  byActionType: { game_over: 1 },
  actorSeatIds: [],
  playerNames: {},
  status: 'completed',
  winningTeam: 1,
  lastActionType: 'game_over',
  roundNumbers: [1, 2, 3],
  firstTimestamp: null,
  lastTimestamp: null,
  ...overrides,
});

const eventLog = (summarizeByRoomId: jest.Mock): IGameEventLogService => ({
  log: jest.fn(),
  listByRoomId: jest.fn(),
  replayByRoomId: jest.fn(),
  summarizeByRoomId,
});

describe('GetUserRecentGameHistoryUseCase', () => {
  it('lists each completed match of a room as its own entry, summarised for that match only', async () => {
    const roomRepository: Pick<
      IRoomRepository,
      'findRecentCompletedMatchesByUserId'
    > = {
      findRecentCompletedMatchesByUserId: jest.fn().mockResolvedValue([
        {
          matchId: 'match-rematch',
          roomId: 'room-1',
          roomName: 'Alpha room',
          teamNames: { 0: '111', 1: '222' },
          completedAt: new Date('2026-04-16T01:00:00.000Z'),
          winningTeam: 0,
        },
        {
          matchId: 'match-first',
          roomId: 'room-1',
          roomName: 'Alpha room',
          teamNames: { 0: '111', 1: '222' },
          completedAt: new Date('2026-04-16T00:20:00.000Z'),
          winningTeam: 1,
        },
      ]),
    };
    const summarizeByRoomId = jest
      .fn()
      .mockImplementation((_roomId: string, query: { matchId: string }) =>
        Promise.resolve(
          query.matchId === 'match-first'
            ? summary({ totalEntries: 12, roundNumbers: [1, 2, 3] })
            : summary({ totalEntries: 6, roundNumbers: [1] }),
        ),
      );

    const useCase = new GetUserRecentGameHistoryUseCase(
      roomRepository as IRoomRepository,
      eventLog(summarizeByRoomId),
    );

    await expect(useCase.execute('user-1')).resolves.toEqual([
      {
        matchId: 'match-rematch',
        roomId: 'room-1',
        roomName: 'Alpha room',
        completedAt: new Date('2026-04-16T01:00:00.000Z'),
        roundCount: 1,
        totalEntries: 6,
        teamNames: { 0: '111', 1: '222' },
        winningTeam: 0,
        lastActionType: 'game_over',
      },
      {
        matchId: 'match-first',
        roomId: 'room-1',
        roomName: 'Alpha room',
        completedAt: new Date('2026-04-16T00:20:00.000Z'),
        roundCount: 3,
        totalEntries: 12,
        teamNames: { 0: '111', 1: '222' },
        winningTeam: 1,
        lastActionType: 'game_over',
      },
    ]);

    expect(
      roomRepository.findRecentCompletedMatchesByUserId,
    ).toHaveBeenCalledWith('user-1', 10);
    expect(summarizeByRoomId).toHaveBeenCalledWith('room-1', {
      matchId: 'match-first',
    });
    expect(summarizeByRoomId).toHaveBeenCalledWith('room-1', {
      matchId: 'match-rematch',
    });
  });

  it('omits matches whose retained history has been pruned', async () => {
    const roomRepository: Pick<
      IRoomRepository,
      'findRecentCompletedMatchesByUserId'
    > = {
      findRecentCompletedMatchesByUserId: jest.fn().mockResolvedValue([
        {
          matchId: 'match-kept',
          roomId: 'room-kept',
          roomName: 'Retained room',
          completedAt: new Date('2026-04-16T00:05:00.000Z'),
          winningTeam: 0,
        },
        {
          matchId: 'match-pruned',
          roomId: 'room-pruned',
          roomName: 'Pruned room',
          completedAt: new Date('2026-04-15T00:05:00.000Z'),
          winningTeam: 1,
        },
      ]),
    };
    const summarizeByRoomId = jest
      .fn()
      .mockImplementation((roomId: string) =>
        Promise.resolve(
          roomId === 'room-kept'
            ? summary({ roomId, totalEntries: 2 })
            : summary({ roomId, totalEntries: 0, roundNumbers: [] }),
        ),
      );

    const useCase = new GetUserRecentGameHistoryUseCase(
      roomRepository as IRoomRepository,
      eventLog(summarizeByRoomId),
    );

    await expect(useCase.execute('user-1')).resolves.toEqual([
      expect.objectContaining({ matchId: 'match-kept', totalEntries: 2 }),
    ]);
  });
});
