import type { Metadata } from 'next';
import { Navigation } from '@/components/layout/Navigation';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { TutorialWhitepaper } from '@/components/tutorial/whitepaper/TutorialWhitepaper';
import { publicPageMetadata } from '@/lib/seo';

import styles from '../tutorial/page.module.scss';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return publicPageMetadata('/docs', locale, {
    ja: {
      title: '明専トランプのルール解説｜明トラ Online',
      description: '明専トランプ（明トラ）の詳しいルール。カードの強さ、吹き（宣言）、ネグリ、得点の数え方を順に説明します。',
    },
    en: {
      title: 'Meisen Trump rules | Meitra Online',
      description: 'The full rules of Meisen Trump: card strength, bidding, the Negri card, and scoring, explained step by step.',
    },
  });
}

export default function DocsPage() {
  return (
    <ProtectedRoute requireAuth={false}>
      <div className={styles.container}>
        <Navigation />
        <main className={styles.main}>
          <TutorialWhitepaper />
        </main>
      </div>
    </ProtectedRoute>
  );
}
