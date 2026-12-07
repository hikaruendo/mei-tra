import {createSupportApiClient} from '@meitra/api-client/support';
import {config} from '@/lib/config';
export const supportApi=createSupportApiClient({baseUrl:`${config.backendUrl}/api/support`});
