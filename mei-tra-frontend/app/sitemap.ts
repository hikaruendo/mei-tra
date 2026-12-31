import type { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';
import { localizedUrl, PUBLIC_PATHS } from '@/lib/seo';

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.flatMap((path) =>
    routing.locales.map((locale) => ({
      url: localizedUrl(path, locale),
      alternates: {
        languages: { ja: localizedUrl(path, 'ja'), en: localizedUrl(path, 'en') },
      },
    })),
  );
}
