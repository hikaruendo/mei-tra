import type { Metadata } from 'next';
import { Navigation } from '@/components/layout/Navigation';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { TutorialGame } from '@/components/tutorial/TutorialGame';
import { publicPageMetadata } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return publicPageMetadata('/tutorial', locale, {
    ja: {
      title: '遊びながら覚えるチュートリアル｜明トラ Online',
      description: '明専トランプの1ラウンドの流れを、実際にカードを出しながら覚えられるチュートリアルです。登録なしで遊べます。',
    },
    en: {
      title: 'Interactive tutorial | Meitra Online',
      description: 'Learn how a round of Meisen Trump works by playing the cards yourself. No account needed.',
    },
  });
}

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
