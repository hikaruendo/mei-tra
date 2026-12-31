import type { Metadata } from "next";
import Script from "next/script";
import { getLocale } from "next-intl/server";
import "./globals.scss";
import { NORMALIZED_FONT_SIZE_PRESETS } from "@/lib/preferences";
import { INTERNAL_TRAFFIC_KEY } from "@/lib/analytics";
import { AuthProvider } from "@/contexts/AuthContext";
import { BgmProvider } from "@/contexts/BgmContext";
import { SocialSocketProvider } from "@/contexts/SocialSocketContext";

export const metadata: Metadata = {
  title: "Meitra - オンラインマルチプレイヤーカードゲーム",
  description: "4人対戦のオンラインカードゲーム「Meitra」をプレイしよう",
};

const preferenceBootstrapScript = `
  (function () {
    try {
      var root = document.documentElement;
      var theme = localStorage.getItem('theme');
      var resolvedTheme = theme === 'system'
        ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : (theme === 'light' || theme === 'dark' ? theme : 'dark');
      root.setAttribute('data-theme', resolvedTheme);

      var fontSize = localStorage.getItem('fontSize');
      var fontSizePresets = ${JSON.stringify(NORMALIZED_FONT_SIZE_PRESETS)};
      var resolvedFontSize = Object.prototype.hasOwnProperty.call(fontSizePresets, fontSize)
        ? fontSizePresets[fontSize]
        : 'standard';
      root.setAttribute('data-font-size', resolvedFontSize);
    } catch (error) {
      console.warn('[preferences] Failed to apply boot preferences', error);
    }
  })();
`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = await getLocale();
  const gaId = process.env.NEXT_PUBLIC_GA_ID;

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: preferenceBootstrapScript }}
        />
      </head>
      <body className="antialiased">
        {gaId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
              strategy="afterInteractive"
            />
            <Script id="ga4" strategy="afterInteractive">
              {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                try {
                  if (localStorage.getItem('${INTERNAL_TRAFFIC_KEY}') === '1') {
                    gtag('set', { traffic_type: 'internal' });
                  }
                } catch (e) {}
                gtag('config', '${gaId}');
              `}
            </Script>
          </>
        )}
        <AuthProvider>
          <BgmProvider>
            <SocialSocketProvider>
              {children}
            </SocialSocketProvider>
          </BgmProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
