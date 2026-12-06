import { notFound } from 'next/navigation';
import { createSupportApiClient } from '@meitra/api-client/support';
import { createClient } from '@/lib/supabase-server';
import { getBackendApiUrl } from '@/lib/backend-api';
import { Navigation } from '@/components/layout/Navigation';
import { Footer } from '@/components/layout/Footer';
import { SupportAdminPanel } from '@/components/support/SupportAdminPanel';
import styles from '../page.module.scss';
export const dynamic = 'force-dynamic';

export default async function SupportAdminPage() {
  let operator = false;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) {
      // Only forward the token. The backend verifies identity and operator access;
      // never use the cookie's embedded user/metadata as an authorization decision.
      const api = createSupportApiClient({
        baseUrl: getBackendApiUrl('/support'),
        fetchImpl: (url, options) =>
          fetch(url, {
            ...options,
            signal: AbortSignal.timeout(5000),
          }),
      });
      operator = (await api.capabilities(token)).operator;
    }
  } catch {
    // A failed permission check must not reveal or render the private screen.
  }
  if (!operator) notFound();
  return (
    <>
      <Navigation />
      <main className={styles.main}>
        <SupportAdminPanel />
      </main>
      <Footer />
    </>
  );
}
