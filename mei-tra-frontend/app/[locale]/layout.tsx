import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://meitra.kando1.com';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;

  const title = locale === 'ja'
    ? '明トラ Online｜明専トランプを無料でオンライン対戦'
    : 'Meitra Online | Play Meisen Trump for free';
  const description = locale === 'ja'
    ? '相棒とは、カードで話す。明専トランプは4人2チームのトリックテイキング。友達とオンライン対戦も、ひとりでCOM対戦も、登録なしで遊べます。'
    : 'Let the cards do the talking. Play Meitra, a four-player Japanese trick-taking game, with friends or computer players. No sign-up required.';
  const path = locale === 'ja' ? '/' : `/${locale}`;
  const url = new URL(path, SITE_URL).toString();
  const socialImage = new URL(
    locale === 'ja' ? '/landing/og-ja.png' : '/landing/og-en.png',
    SITE_URL,
  ).toString();

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    keywords: locale === 'ja'
      ? ['明専トランプ', '明専トランプとは', 'Mei-Tra', 'トランプゲーム', 'オンライン対戦']
      : ['Meisen Trump', 'Mei-Tra', 'what is meisen trump', 'online card game'],
    alternates: {
      canonical: url,
      languages: {
        ja: new URL('/', SITE_URL).toString(),
        en: new URL('/en', SITE_URL).toString(),
      },
    },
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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {children}
    </NextIntlClientProvider>
  );
}
