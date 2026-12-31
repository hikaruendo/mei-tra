import type { Metadata } from 'next';
import { publicPageMetadata } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return publicPageMetadata('/terms', locale, {
    ja: {
      title: '利用規約｜明トラ Online',
      description: '明専トランプ（Mei-Tra）オンラインゲームサービスの利用規約です。',
    },
    en: {
      title: 'Terms of Service | Meitra Online',
      description: 'Terms of Service for the Mei-Tra online card game.',
    },
  });
}

export default function TermsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
