import { createPublicPlayerProfileApiClient } from '@meitra/api-client/public-player-profile';

export const publicPlayerProfileApi = createPublicPlayerProfileApiClient({ baseUrl: '/api/players' });
