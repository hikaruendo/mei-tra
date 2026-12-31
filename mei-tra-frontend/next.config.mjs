import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

/** @type {import('next').NextConfig} */
const normalizeBackendUrl = (url) => {
  if (!url) return null;
  const trimmed = url.replace(/\/+$/, '');
  return trimmed.endsWith('/api') ? trimmed.slice(0, -4) : trimmed;
};

const backendBaseUrl = normalizeBackendUrl(process.env.NEXT_PUBLIC_BACKEND_URL);

const nextConfig = {
  reactStrictMode: true,
  // Next streams metadata into <body> for browsers and Googlebot, but Google only
  // accepts a canonical link in <head>. Matching every user agent turns that off.
  htmlLimitedBots: /.*/,
  sassOptions: {
    // Compressed Sass output starts with a BOM when it has non-ASCII text.
    // Next joins modules into one file, so the BOM lands mid-file and breaks
    // the selector after it. The CSS is served as UTF-8 anyway.
    charset: false,
  },
  experimental: {
    externalDir: true,
  },
  webpack: (config, { isServer }) => {
    config.resolve.fallback = { fs: false, path: false };
    // Only browsers read the music. A server copy would be packed into every page's function.
    config.module.rules.push({ test: /\.m4a$/, type: 'asset/resource', generator: { emit: !isServer } });
    return config;
  },
  images: {
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '54321',
        pathname: '/storage/v1/object/public/**',
      },
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
    ],
    dangerouslyAllowSVG: true,
    contentDispositionType: 'attachment',
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
  },
  async rewrites() {
    return [
      {
        // Exclude Next.js internal API routes (backend-status) from the backend proxy
        source: '/api/:path((?!backend-status).*)',
        destination: backendBaseUrl
          ? `${backendBaseUrl}/api/:path*`
          : 'http://localhost:3333/api/:path*',
      },
    ];
  },
};

export default withNextIntl(nextConfig);
