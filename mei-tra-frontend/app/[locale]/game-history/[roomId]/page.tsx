import { Navigation } from '@/components/layout/Navigation';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { GameHistoryPageClient } from '@/components/game/GameHistoryPageClient';
import styles from './page.module.scss';

export default async function GameHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<{ matchId?: string | string[] }>;
}) {
  const { roomId } = await params;
  const { matchId } = await searchParams;

  return (
    <ProtectedRoute requireAuth={true}>
      <div className={styles.container}>
        <Navigation />
        <main className={styles.main}>
          <GameHistoryPageClient
            roomId={roomId}
            matchId={typeof matchId === 'string' ? matchId : undefined}
          />
        </main>
      </div>
    </ProtectedRoute>
  );
}
