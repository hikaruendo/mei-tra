import { ProfileApiError } from '@meitra/api-client/profile';
import { publicPlayerProfileApi } from '@/lib/api/public-player-profile';
import {
  clearPlayerProfileCache,
  getPlayerProfile,
} from '@/lib/utils/profileUtils';

jest.mock('@/lib/api/public-player-profile', () => ({
  publicPlayerProfileApi: { fetchProfile: jest.fn() },
}));

const fetchProfile = publicPlayerProfileApi.fetchProfile as jest.Mock;
const getAccessToken = jest.fn();
const player = { name: '席の名前', userId: 'user-1', isAuthenticated: true };

describe('getPlayerProfile', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    clearPlayerProfileCache();
    getAccessToken.mockResolvedValue('access-token');
  });

  it('公開プロフィールを1回だけ読み、名前とアバターを返す', async () => {
    fetchProfile.mockResolvedValue({
      id: 'user-1',
      displayName: '太郎',
      avatarUrl: 'https://example.test/a.webp',
    });
    const expected = {
      displayName: '太郎',
      avatarUrl: 'https://example.test/a.webp',
      isAuthenticated: true,
    };

    await expect(getPlayerProfile(player, getAccessToken)).resolves.toEqual(expected);
    await expect(getPlayerProfile(player, getAccessToken)).resolves.toEqual(expected);
    expect(fetchProfile).toHaveBeenCalledTimes(1);
    expect(fetchProfile).toHaveBeenCalledWith('user-1', 'access-token');
  });

  it('公開プロフィールが無いゲストは席の名前で表示し、読み直しを繰り返さない', async () => {
    fetchProfile.mockRejectedValue(new ProfileApiError('Failed to load player', 404));

    await getPlayerProfile(player, getAccessToken);
    await expect(
      getPlayerProfile({ ...player, name: '新しい名前' }, getAccessToken),
    ).resolves.toEqual({
      displayName: '新しい名前',
      avatarUrl: undefined,
      isAuthenticated: false,
    });
    expect(fetchProfile).toHaveBeenCalledTimes(1);
  });

  it('トークンが無いときは席の名前で表示し、取得できるようになったら読む', async () => {
    getAccessToken.mockResolvedValueOnce(null);
    fetchProfile.mockResolvedValue({ id: 'user-1', displayName: '太郎', avatarUrl: null });

    await expect(getPlayerProfile(player, getAccessToken)).resolves.toMatchObject({
      displayName: '席の名前',
    });
    expect(fetchProfile).not.toHaveBeenCalled();
    await expect(getPlayerProfile(player, getAccessToken)).resolves.toMatchObject({
      displayName: '太郎',
    });
  });
});
