import type { Metadata } from 'next';
import { pageAlternates } from '@/lib/seo';
import { HomePage } from './HomePage';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: pageAlternates('/', locale) };
}

export default function Page() {
  return <HomePage />;
}
