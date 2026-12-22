import { act, renderHook } from '@testing-library/react';
import { useGameHistory } from '@/hooks/useGameHistory';

const mockFetchReplay = jest.fn();
const mockGetAccessToken = jest.fn().mockResolvedValue('token');
jest.mock('@/lib/api/game-history', () => ({
  fetchGameHistoryReplay: (...args: unknown[]) => mockFetchReplay(...args),
  fetchGameHistorySummary: jest.fn(),
}));
jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ getAccessToken: mockGetAccessToken }),
}));

it('ignores a response for the previous match that arrives after the current one', async () => {
  const respond: Record<string, (value: unknown) => void> = {};
  mockFetchReplay.mockImplementation(
    (_roomId: string, _token: string, query: { matchId: string }) =>
      new Promise((resolve) => {
        respond[query.matchId] = resolve;
      }),
  );
  const options = (matchId: string) => ({
    includeSummary: false,
    replayQuery: { matchId },
  });
  const { result, rerender } = renderHook(
    (props: ReturnType<typeof options>) => useGameHistory('room-1', true, props),
    { initialProps: options('match-1') },
  );
  await act(async () => {});
  rerender(options('match-2'));
  await act(async () => {});

  await act(async () => respond['match-2']({ roomId: 'match-2' }));
  await act(async () => respond['match-1']({ roomId: 'match-1' }));

  expect(result.current.replay).toEqual({ roomId: 'match-2' });
  expect(result.current.isLoading).toBe(false);
});
