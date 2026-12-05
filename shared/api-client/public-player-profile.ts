import type { PublicPlayerProfileDto } from '@meitra/contracts/profile';
import { ProfileApiError } from './profile';
import { loadAuthenticatedResource } from './authenticated-load';

export interface PublicPlayerProfileApiClient {
  fetchProfile(userId: string, token: string, signal?: AbortSignal): Promise<PublicPlayerProfileDto>;
}

export function createPublicPlayerProfileApiClient({ baseUrl, fetchImpl }: {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}): PublicPlayerProfileApiClient {
  const request = fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  return {
    async fetchProfile(userId, token, signal) {
      const response = await request(`${baseUrl.replace(/\/+$/, '')}/${encodeURIComponent(userId)}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });
      if (!response.ok) throw new ProfileApiError('Failed to load player', response.status);
      return response.json() as Promise<PublicPlayerProfileDto>;
    },
  };
}

export function loadPublicPlayerProfile({ client, userId, getAccessToken, onLoaded, onFailed }: {
  client: PublicPlayerProfileApiClient;
  userId: string;
  getAccessToken: () => Promise<string | null>;
  onLoaded: (profile: PublicPlayerProfileDto) => void;
  onFailed: (error: unknown) => void;
}): () => void {
  return loadAuthenticatedResource({
    getAccessToken,
    fetchResource: (token, signal) => client.fetchProfile(userId, token, signal),
    onLoaded,
    onFailed,
  });
}
