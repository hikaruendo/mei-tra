import { Navigation } from '@/components/layout/Navigation';
import { Footer } from '@/components/layout/Footer';
import styles from './page.module.scss';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { SupportPanel } from '@/components/support/SupportPanel';
export default function SupportPage() {
  return (
    <ProtectedRoute requireAuth>
      <Navigation />
      <main className={styles.main}>
        <SupportPanel />
      </main>
      <Footer />
    </ProtectedRoute>
  );
}
