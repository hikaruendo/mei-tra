import { asSeatId } from '../../types/identity.types';
import type { PlayerTitlesService } from '../../services/player-titles.service';
import type { IRoomService } from '../../services/interfaces/room-service.interface';
import { ProcessGameOverUseCase } from '../process-game-over.use-case';

const seat = (name: string, team: 0 | 1, userId?: string) => ({
  seatId: asSeatId(name),
  team,
  ...(userId && { userId, isAuthenticated: true }),
});

describe('Titles when a match ends', () => {
  const setup = (award: jest.Mock) => {
    const updateUserGameStats = jest.fn().mockResolvedValue(undefined);
    const rooms = {
      getRoom: jest.fn().mockResolvedValue({
        players: [
          seat('a', 0, 'user-a'),
          seat('b', 1, 'user-b'),
          seat('com-1', 0),
          seat('com-2', 1),
        ],
      }),
      updateUserGameStats,
    } as unknown as IRoomService;
    const useCase = new ProcessGameOverUseCase(rooms, undefined, {
      award,
    } as unknown as PlayerTitlesService);
    return {
      updateUserGameStats,
      run: () =>
        useCase.execute({
          roomId: 'room',
          resetDelayMs: 0,
          winningTeam: 0,
          teamScores: {
            0: { play: 0, total: 5 },
            1: { play: 0, total: 1 },
          },
        }),
    };
  };

  it('judges each seated person, never a COM seat, after the match is counted', async () => {
    const order: string[] = [];
    const award = jest.fn((id: string) => {
      order.push(`award ${id}`);
      return Promise.resolve(null);
    });
    const { run, updateUserGameStats } = setup(award);
    updateUserGameStats.mockImplementation((id: string) => {
      order.push(`count ${id}`);
      return Promise.resolve();
    });
    await run();
    expect(order).toEqual([
      'count user-a',
      'count user-b',
      'award user-a',
      'award user-b',
    ]);
  });

  it('does not hold the match result back while titles are being saved', async () => {
    const award = jest.fn(() => new Promise(() => undefined));
    const { run } = setup(award);
    await expect(run()).resolves.toBeUndefined();
    expect(award).toHaveBeenCalledTimes(2);
  });

  it('finishes the match when titles cannot be saved', async () => {
    const award = jest.fn().mockRejectedValue(new Error('no such table'));
    const { run } = setup(award);
    await expect(run()).resolves.toBeUndefined();
    expect(award).toHaveBeenCalledTimes(2);
  });
});
