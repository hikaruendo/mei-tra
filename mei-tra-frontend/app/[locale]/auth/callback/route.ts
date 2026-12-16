import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase-server';
import { safeAuthReturnPath } from '@/lib/auth-return-path';
import { OAUTH_LOGIN_COOKIE } from '@/lib/analytics';

function buildLocalizedPath(locale: string, path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  if (locale === 'ja') {
    return normalizedPath;
  }

  return `/${locale}${normalizedPath}`;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale } = await params;
  const code = request.nextUrl.searchParams.get('code');
  const nextPath = request.nextUrl.searchParams.get('next') ?? '/';
  const safeNextPath = safeAuthReturnPath(nextPath);

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      const response = NextResponse.redirect(
        new URL(buildLocalizedPath(locale, safeNextPath), request.url),
      );
      response.cookies.set(OAUTH_LOGIN_COOKIE, 'google', {
        maxAge: 120,
        path: '/',
        sameSite: 'lax',
      });
      return response;
    }
  }

  const errorUrl = new URL(
    buildLocalizedPath(locale, '/auth/login'),
    request.url,
  );
  errorUrl.searchParams.set('error', 'auth_callback_failed');
  if (safeNextPath !== '/') errorUrl.searchParams.set('next', safeNextPath);

  return NextResponse.redirect(errorUrl);
}
