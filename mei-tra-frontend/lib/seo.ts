import type { Metadata } from 'next';

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://meitra.kando1.com';

type PageText = { title: string; description: string };

export function localizedUrl(path: string, locale: string): string {
  const localized = locale === 'ja' ? path : `/${locale}${path === '/' ? '' : path}`;
  return new URL(localized, SITE_URL).toString();
}

export function socialImageUrl(locale: string): string {
  return new URL(locale === 'ja' ? '/landing/og-ja.png' : '/landing/og-en.png', SITE_URL).toString();
}

export function pageAlternates(path: string, locale: string): Metadata['alternates'] {
  return {
    canonical: localizedUrl(path, locale),
    languages: {
      ja: localizedUrl(path, 'ja'),
      en: localizedUrl(path, 'en'),
      'x-default': localizedUrl(path, 'ja'),
    },
  };
}

// Every indexable page declares its own path here. The locale layout must not
// set a canonical: child pages would inherit it and point at the top page.
export function publicPageMetadata(
  path: string,
  locale: string,
  text: { ja: PageText; en: PageText },
): Metadata {
  const { title, description } = locale === 'ja' ? text.ja : text.en;
  const images = [socialImageUrl(locale)];

  return {
    title,
    description,
    alternates: pageAlternates(path, locale),
    openGraph: {
      title,
      description,
      url: localizedUrl(path, locale),
      siteName: locale === 'ja' ? '明トラ Online' : 'Meitra Online',
      locale: locale === 'ja' ? 'ja_JP' : 'en_US',
      type: 'website',
      images,
    },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export const PUBLIC_PATHS = ['/', '/docs', '/tutorial', '/terms', '/privacy', '/account-deletion'] as const;

// These need a login, so a crawler only ever sees the same sign-in message.
const PRIVATE_PATH = /^(?:\/(?:ja|en))?\/(?:rooms|profile|leaderboard|players|game-history|auth|support)(?:\/|$)/;

export function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PATH.test(pathname);
}
