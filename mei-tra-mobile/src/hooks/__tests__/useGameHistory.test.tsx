import TestRenderer, { act } from 'react-test-renderer';

import { useGameHistory } from '../useGameHistory';

const mockFetchReplay = jest.fn();
const mockGetAccessToken = jest.fn().mockResolvedValue('token');
jest.mock('@/lib/game-history-api', () => ({
  fetchGameHistoryReplay: (...args: unknown[]) => mockFetchReplay(...args),
  fetchGameHistorySummary: jest.fn().mockResolvedValue(null),
}));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ getAccessToken: mockGetAccessToken }),
}));
jest.mock('@/i18n', () => ({ t: (key: string) => key }));

let current: ReturnType<typeof useGameHistory>;
function Probe({ matchId }: { matchId: string }) {
  current = useGameHistory('room-1', true, matchId);
  return null;
}

it('ignores a response for the previous match that arrives after the current one', async () => {
  const respond: Record<string, (value: unknown) => void> = {};
  mockFetchReplay.mockImplementation(
    (_roomId: string, _token: string, query: { matchId: string }) =>
      new Promise((resolve) => {
        respond[query.matchId] = resolve;
      }),
  );
  let renderer!: ReturnType<typeof TestRenderer.create>;
  await act(async () => {
    renderer = TestRenderer.create(<Probe matchId="match-1" />);
  });
  await act(async () => {
    renderer.update(<Probe matchId="match-2" />);
  });

  await act(async () => respond['match-2']({ roomId: 'match-2' }));
  await act(async () => respond['match-1']({ roomId: 'match-1' }));

  expect(current.replay).toEqual({ roomId: 'match-2' });
  expect(current.loading).toBe(false);
});
