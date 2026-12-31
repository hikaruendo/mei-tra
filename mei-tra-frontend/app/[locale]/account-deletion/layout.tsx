import type { Metadata } from 'next';
import { publicPageMetadata } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return publicPageMetadata('/account-deletion', locale, {
    ja: {
      title: 'Meitraのアカウント削除',
      description: 'Meitraのアカウントと関連データの削除を依頼できます。',
    },
    en: {
      title: 'Delete your Meitra account',
      description: 'Request deletion of your Meitra account and associated data.',
    },
  });
}

export default function AccountDeletionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
