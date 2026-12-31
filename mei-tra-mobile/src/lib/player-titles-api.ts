import { createPlayerTitlesApiClient } from '@meitra/api-client/player-titles';
import { config } from '@/lib/config';

export const playerTitlesApi = createPlayerTitlesApiClient({ baseUrl: `${config.backendUrl}/api/player-titles` });
