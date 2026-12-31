import {
  isPlayerTitleKey,
  type PlayerTitleKey,
  type PlayerTitlesDto,
  type SeePlayerTitlesRequestDto,
  type WearPlayerTitleRequestDto,
} from '@meitra/contracts/titles';
import { loadAuthenticatedResource } from './authenticated-load';
import { ProfileApiError } from './profile';

export interface PlayerTitlesApiClient {
  /** Fails with status 404 for guests and while the server has titles switched off. */
  fetchTitles(token: string, signal?: AbortSignal): Promise<PlayerTitlesDto>;
  wear(title: PlayerTitleKey | null, token: string): Promise<void>;
  markSeen(titles: PlayerTitleKey[], token: string): Promise<void>;
}

export function createPlayerTitlesApiClient({ baseUrl, fetchImpl }: {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}): PlayerTitlesApiClient {
  const request = fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const root = baseUrl.replace(/\/+$/, '');
  const send = async (
    method: 'PUT' | 'POST',
    path: string,
    body: WearPlayerTitleRequestDto | SeePlayerTitlesRequestDto,
    token: string,
  ) => {
    const response = await request(`${root}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new ProfileApiError('Failed to update titles', response.status);
  };

  return {
    async fetchTitles(token, signal) {
      const response = await request(root, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });
      if (!response.ok) throw new ProfileApiError('Failed to load titles', response.status);
      const { worn, titles } = (await response.json()) as PlayerTitlesDto;
      // A newer server may send titles this build has no name or picture for.
      return {
        worn: isPlayerTitleKey(worn) ? worn : null,
        titles: titles.filter(({ key }) => isPlayerTitleKey(key)),
      };
    },
    wear: (title, token) => send('PUT', '/worn', { title }, token),
    markSeen: (titles, token) => send('POST', '/seen', { titles }, token),
  };
}

export function loadPlayerTitles({ client, getAccessToken, onLoaded, onFailed }: {
  client: PlayerTitlesApiClient;
  getAccessToken: () => Promise<string | null>;
  onLoaded: (titles: PlayerTitlesDto) => void;
  onFailed: (error: unknown) => void;
}): () => void {
  return loadAuthenticatedResource({
    getAccessToken,
    fetchResource: (token, signal) => client.fetchTitles(token, signal),
    onLoaded,
    onFailed,
  });
}
