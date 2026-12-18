import {
  fetchGameHistoryReplay,
  fetchGameHistorySummary,
} from '@/lib/game-history-api';

jest.mock('@/lib/config', () => ({
  config: {
    backendUrl: 'https://backend.example.com',
  },
}));

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
});

describe('game history api', () => {
  it('asks for one game when a matchId is given', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await fetchGameHistoryReplay('room-1', 'token', { matchId: 'match-1' });
    await fetchGameHistorySummary('room-1', 'token', { matchId: 'match-1' });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://backend.example.com/api/game-history/room-1/replay?matchId=match-1',
      'https://backend.example.com/api/game-history/room-1/summary?matchId=match-1',
    ]);
  });

  it('reads the whole room without a matchId', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await fetchGameHistoryReplay('room-1', 'token');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://backend.example.com/api/game-history/room-1/replay',
      { headers: { Authorization: 'Bearer token' } },
    );
  });
});
