import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PublicPlayerProfile } from '@/components/profile/PublicPlayerProfile';

export default async function PlayerProfilePage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  return <ProtectedRoute requireAuth><PublicPlayerProfile userId={userId} /></ProtectedRoute>;
}
