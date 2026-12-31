import type { Metadata } from 'next';
import { publicPageMetadata } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return publicPageMetadata('/privacy', locale, {
    ja: {
      title: 'プライバシーポリシー｜明トラ Online',
      description: '明専トランプ（Mei-Tra）オンラインゲームサービスで収集・利用する情報についての説明です。',
    },
    en: {
      title: 'Privacy Policy | Meitra Online',
      description: 'What information the Mei-Tra online card game collects and how it is used.',
    },
  });
}

export default function PrivacyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
