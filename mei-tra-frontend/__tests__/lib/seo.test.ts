import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import { isPrivatePath, localizedUrl, PUBLIC_PATHS, publicPageMetadata } from '@/lib/seo';

const text = {
  ja: { title: 'ルール', description: '説明' },
  en: { title: 'Rules', description: 'About' },
};

describe('seo', () => {
  it('points each page at itself in its own language', () => {
    expect(publicPageMetadata('/docs', 'ja', text).alternates?.canonical).toBe('https://meitra.kando1.com/docs');
    expect(publicPageMetadata('/docs', 'en', text)).toMatchObject({
      title: 'Rules',
      alternates: {
        canonical: 'https://meitra.kando1.com/en/docs',
        languages: { ja: 'https://meitra.kando1.com/docs', en: 'https://meitra.kando1.com/en/docs' },
      },
    });
    expect(localizedUrl('/', 'en')).toBe('https://meitra.kando1.com/en');
  });

  it('treats login-only pages as private in both languages', () => {
    for (const p of ['/rooms', '/en/rooms', '/players/abc', '/en/auth/login', '/leaderboard']) {
      expect(isPrivatePath(p)).toBe(true);
    }
    for (const p of [...PUBLIC_PATHS, '/en', '/en/docs', '/roomsy']) {
      expect(isPrivatePath(p)).toBe(false);
    }
  });

  it('classifies every page as public or private', () => {
    const root = path.join(process.cwd(), 'app/[locale]');
    const pages = (readdirSync(root, { recursive: true }) as string[])
      .filter((file) => path.basename(file) === 'page.tsx')
      .map((file) => `/${path.dirname(file)}`.replace(/^\/\.$/, '/'));
    const unclassified = pages.filter(
      (page) => !isPrivatePath(page) && !(PUBLIC_PATHS as readonly string[]).includes(page),
    );
    expect(unclassified).toEqual([]);
  });

  it('does not set a canonical in the locale layout, which every page inherits', () => {
    const layout = readFileSync(path.join(process.cwd(), 'app/[locale]/layout.tsx'), 'utf8');
    expect(layout).not.toMatch(/alternates|canonical/);
  });
});
