import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database.generated.types';
import { ResendOperatorEmail } from '../src/adapters/resend-operator-email';
import { SupabaseSupportNotificationRepository } from '../src/support-notifications/supabase-support-notification.repository';
import { ResendSupportNotifier } from '../src/support-notifications/resend-support-notifier';
import { SupportNotificationWorker } from '../src/support-notifications/support-notification-worker';

function required(name: string): string {
  const value = process.env[name];
  if (!value)
    throw new Error(`support_notification_configuration_missing:${name}`);
  return value;
}
async function main() {
  if (process.env.SUPPORT_NOTIFY_ENABLED !== 'true') {
    console.log('Support notifications disabled');
    return;
  }
  const client = createClient<Database>(
    required('SUPABASE_URL'),
    required('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const worker = new SupportNotificationWorker(
    new SupabaseSupportNotificationRepository(client),
    new ResendSupportNotifier(
      new ResendOperatorEmail(
        required('RESEND_API_KEY'),
        required('SUPPORT_NOTIFY_FROM'),
      ),
    ),
  );
  const result = await worker.run();
  console.log(JSON.stringify(result));
  if (result.failed) process.exitCode = 1;
}
void main().catch((error: unknown) => {
  console.error(
    'Support notifications failed:',
    error instanceof Error ? error.message : 'unknown',
  );
  process.exitCode = 1;
});
