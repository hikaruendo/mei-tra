import { Navigation } from '@/components/layout/Navigation';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { TutorialGame } from '@/components/tutorial/TutorialGame';

export default function TutorialPage() {
  return (
    <ProtectedRoute requireAuth={false}>
      <Navigation />
      <main>
        <TutorialGame />
      </main>
    </ProtectedRoute>
  );
}
