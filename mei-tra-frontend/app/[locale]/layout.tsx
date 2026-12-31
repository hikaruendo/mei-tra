import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { HtmlLang } from '@/components/layout/HtmlLang';
import { routing } from '@/i18n/routing';
import { localizedUrl, SITE_URL, socialImageUrl } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;

  const title = locale === 'ja'
    ? '明トラ Online｜明専トランプを無料でオンライン対戦'
    : 'Meitra Online | Play Meisen Trump for free';
  const hero = await getTranslations({ locale, namespace: 'landing.hero' });
  const description = [hero('title'), hero('highlight'), hero('note'), hero('summary')]
    .join(locale === 'ja' ? '' : ' ');
  const url = localizedUrl('/', locale);
  const socialImage = socialImageUrl(locale);

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    keywords: locale === 'ja'
      ? ['明専トランプ', '明専トランプとは', 'Mei-Tra', 'トランプゲーム', 'オンライン対戦']
      : ['Meisen Trump', 'Mei-Tra', 'what is meisen trump', 'online card game'],
    openGraph: {
      title,
      description,
      url,
      siteName: locale === 'ja' ? '明トラ Online' : 'Meitra Online',
      locale: locale === 'ja' ? 'ja_JP' : 'en_US',
      type: 'website',
      images: [
        {
          url: socialImage,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [socialImage],
    },
  };
}

function getJsonLd(locale: string) {
  const webApplication = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: '明専トランプ (Mei-Tra)',
    url: SITE_URL,
    description:
      locale === 'ja'
        ? '4人2チーム制の戦略的オンライントランプゲーム。宣言やジャックシステムなど独自ルールを持つトリックテイキングゲームをオンラインで無料プレイ。'
        : 'A strategic 4-player, 2-team online card game. Play this unique trick-taking game with bidding and the Jack system for free.',
    applicationCategory: 'GameApplication',
    image: `${SITE_URL}/brand/meitra-spade.png`,
    operatingSystem: 'Web',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'JPY',
    },
    inLanguage: ['ja', 'en'],
  };

  const organization = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Kando',
    url: 'https://kando1.com',
  };

  return [webApplication, organization];
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as 'ja' | 'en')) {
    notFound();
  }

  const messages = await getMessages();
  const jsonLd = getJsonLd(locale);

  return (
    <NextIntlClientProvider messages={messages}>
      <HtmlLang locale={locale} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {children}
    </NextIntlClientProvider>
  );
}
