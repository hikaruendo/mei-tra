import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { Navigation } from '@/components/layout/Navigation';
import { Footer } from '@/components/layout/Footer';
import { SupportAdminPanel } from '@/components/support/SupportAdminPanel';
import styles from '../page.module.scss';
export default function SupportAdminPage() {
  return (
    <ProtectedRoute requireAuth>
      <Navigation />
      <main className={styles.main}>
        <SupportAdminPanel />
      </main>
      <Footer />
    </ProtectedRoute>
  );
}
