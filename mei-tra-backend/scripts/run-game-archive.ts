import { createClient } from '@supabase/supabase-js';
import { S3Client } from '@aws-sdk/client-s3';
import type { Database } from '../src/types/database.generated.types';
import { GameArchiveWorker } from '../src/archive/game-archive-worker';
import { SupabaseGameArchiveRepository } from '../src/archive/supabase-game-archive.repository';
import { S3GameArchiveStorage } from '../src/archive/s3-game-archive.storage';
import { ResendGameArchiveAlerts } from '../src/archive/resend-game-archive.alerts';
import { archiveErrorCode } from '../src/archive/archive-error-code';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`archive_configuration_missing:${name}`);
  return value;
}
async function main() {
  if (process.env.GAME_LOG_ARCHIVE_ENABLED !== 'true') {
    console.log('Game log archive disabled');
    return;
  }
  const url = required('SUPABASE_URL');
  const key = required('SUPABASE_SERVICE_ROLE_KEY');
  const client = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const storage = new S3GameArchiveStorage(
    new S3Client({ region: required('AWS_REGION'), maxAttempts: 2 }),
    required('GAME_LOG_ARCHIVE_BUCKET'),
  );
  await storage.verifyConfiguration();
  const worker = new GameArchiveWorker(
    new SupabaseGameArchiveRepository(client),
    storage,
    new ResendGameArchiveAlerts(
      required('RESEND_API_KEY'),
      required('GAME_LOG_ARCHIVE_ALERT_FROM'),
    ),
  );
  const result = await worker.run();
  console.log(JSON.stringify(result));
  if (result.failed) process.exitCode = 1;
}
void main().catch((error) => {
  console.error(
    'Game log archive failed. Payloads and provider messages are intentionally not logged.',
    archiveErrorCode(error),
  );
  process.exitCode = 1;
});
