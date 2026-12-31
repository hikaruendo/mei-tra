'use client';

import { useEffect } from 'react';

// The root layout stays mounted when the language is switched, so <html lang>
// would keep the first language without this.
export function HtmlLang({ locale }: { locale: string }) {
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return null;
}
