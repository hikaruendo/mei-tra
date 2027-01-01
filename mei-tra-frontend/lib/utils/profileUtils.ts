import { isKnownPlayerTitle, type PlayerTitleLabel } from '@contracts/titles';
import { ProfileApiError } from '@meitra/api-client/profile';
import type { Player } from '@/types/game.types';
import { publicPlayerProfileApi } from '@/lib/api/public-player-profile';

export interface PlayerProfile {
  displayName: string;
  avatarUrl?: string;
  isAuthenticated: boolean;
  wornTitle?: PlayerTitleLabel;
}

/**
 * プレイヤーのプロフィール情報を取得
 */
type PlayerProfileInput = Pick<
  Player,
  'name' | 'userId' | 'isAuthenticated'
>;

const PROFILE_CACHE_TTL_MS = 5 * 60 * 1000;
const profileCache = new Map<
  string,
  { profile: PlayerProfile | null; expiresAt: number }
>();
const inFlightProfileRequests = new Map<string, Promise<PlayerProfile>>();

export const clearPlayerProfileCache = (userId?: string): void => {
  if (userId) {
    profileCache.delete(userId);
    inFlightProfileRequests.delete(userId);
    return;
  }

  profileCache.clear();
  inFlightProfileRequests.clear();
};

const createFallbackProfile = (name: string): PlayerProfile => ({
  displayName: name,
  avatarUrl: undefined,
  isAuthenticated: false,
});

export const getPlayerProfile = async (
  player: PlayerProfileInput,
  getAccessToken: () => Promise<string | null>,
): Promise<PlayerProfile> => {
  // 認証済みユーザーの場合、プロフィールAPIからデータを取得
  if (player.userId && player.isAuthenticated) {
    const userId = player.userId;
    const cached = profileCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.profile ?? createFallbackProfile(player.name);
    }

    const inFlight = inFlightProfileRequests.get(userId);
    if (inFlight) {
      return inFlight;
    }

    const request = (async () => {
      try {
        const accessToken = await getAccessToken();
        if (!accessToken) return createFallbackProfile(player.name);

        const profileData = await publicPlayerProfileApi.fetchProfile(
          userId,
          accessToken,
        );
        const profile = {
          displayName: profileData.displayName || player.name,
          avatarUrl: profileData.avatarUrl ?? undefined,
          isAuthenticated: true,
          // 新しいサーバーは、この画面がまだ知らない称号を送ることがある。
          wornTitle: isKnownPlayerTitle(profileData.wornTitle) ? profileData.wornTitle : undefined,
        };

        profileCache.set(userId, {
          profile,
          expiresAt: Date.now() + PROFILE_CACHE_TTL_MS,
        });

        return profile;
      } catch (error) {
        // ゲストには公開プロフィールが無い。
        if (error instanceof ProfileApiError && error.status === 404) {
          profileCache.set(userId, {
            profile: null,
            expiresAt: Date.now() + PROFILE_CACHE_TTL_MS,
          });
        } else {
          console.warn('Failed to fetch user profile:', error);
        }
      } finally {
        inFlightProfileRequests.delete(userId);
      }

      return createFallbackProfile(player.name);
    })();

    inFlightProfileRequests.set(userId, request);
    return request;
  }

  // ゲストユーザーまたはAPI取得失敗時のフォールバック
  return createFallbackProfile(player.name);
};

/**
 * デフォルトアバターのURLを取得
 */
export const getDefaultAvatarUrl = (): string => {
  return '/default-avatar.svg';
};
