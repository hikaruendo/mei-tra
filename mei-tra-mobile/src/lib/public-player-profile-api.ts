import { createPublicPlayerProfileApiClient } from '@meitra/api-client/public-player-profile';
import { config } from '@/lib/config';

export const publicPlayerProfileApi = createPublicPlayerProfileApiClient({ baseUrl: `${config.backendUrl}/api/players` });
