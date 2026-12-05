import { createPublicPlayerProfileApiClient, loadPublicPlayerProfile } from '@meitra/api-client/public-player-profile';
import { ProfileApiError } from '@meitra/api-client/profile';
import type { PublicPlayerProfileDto } from '@contracts/profile';

const profile: PublicPlayerProfileDto = { id: 'player', displayName: 'Sample', avatarUrl: null, records: {
  normal: { gamesPlayed: 1, gamesWon: 0, gamesLost: 1, winRate: 0 },
  pro: { gamesPlayed: 0, gamesWon: 0, gamesLost: 0, winRate: 0 },
} };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

it('loads the selected player through the authenticated, uncached public endpoint', async () => {
  const fetchImpl = jest.fn().mockResolvedValue({ ok: true, json: async () => profile });
  const client = createPublicPlayerProfileApiClient({ baseUrl: '/api/players/', fetchImpl });
  await expect(client.fetchProfile('player/id', 'viewer-token')).resolves.toEqual(profile);
  expect(fetchImpl).toHaveBeenCalledWith('/api/players/player%2Fid', expect.objectContaining({ cache: 'no-store', headers: { Authorization: 'Bearer viewer-token' } }));
});

it('preserves 404 versus server errors for unavailable-player UI', async () => {
  const client = createPublicPlayerProfileApiClient({ baseUrl: '/api/players', fetchImpl: jest.fn().mockResolvedValue({ ok: false, status: 404 }) });
  await expect(client.fetchProfile('gone', 'token')).rejects.toEqual(new ProfileApiError('Failed to load player', 404));
});

it('does not request a profile without an authenticated viewer', async () => {
  const fetchProfile = jest.fn(); const onFailed = jest.fn();
  loadPublicPlayerProfile({ client: { fetchProfile }, userId: 'target', getAccessToken: async () => null, onLoaded: jest.fn(), onFailed });
  await flush();
  expect(fetchProfile).not.toHaveBeenCalled();
  expect(onFailed).toHaveBeenCalledTimes(1);
});

it('cancels a pending token lookup without fetching or publishing stale data', async () => {
  let resolveToken!: (token: string) => void;
  const fetchProfile = jest.fn(); const onLoaded = jest.fn(); const onFailed = jest.fn();
  const cancel = loadPublicPlayerProfile({ client: { fetchProfile }, userId: 'old-player', getAccessToken: () => new Promise((resolve) => { resolveToken = resolve; }), onLoaded, onFailed });
  cancel(); resolveToken('token'); await flush();
  expect(fetchProfile).not.toHaveBeenCalled(); expect(onLoaded).not.toHaveBeenCalled(); expect(onFailed).not.toHaveBeenCalled();
});

it('ignores an old player response that arrives after cancellation', async () => {
  let finish!: (value: PublicPlayerProfileDto) => void;
  const onLoaded = jest.fn(); const onFailed = jest.fn();
  const cancel = loadPublicPlayerProfile({ client: { fetchProfile: () => new Promise((resolve) => { finish = resolve; }) }, userId: 'old-player', getAccessToken: async () => 'token', onLoaded, onFailed });
  await flush(); cancel(); finish(profile); await flush();
  expect(onLoaded).not.toHaveBeenCalled(); expect(onFailed).not.toHaveBeenCalled();
});
