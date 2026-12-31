import { createPlayerTitlesApiClient } from '@meitra/api-client/player-titles';

export const playerTitlesApi = createPlayerTitlesApiClient({ baseUrl: '/api/player-titles' });
