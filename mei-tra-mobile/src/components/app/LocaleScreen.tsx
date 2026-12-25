import { Fragment, type PropsWithChildren } from 'react';

import { useLocale } from '@/context/LocaleContext';

/**
 * Remounts a screen when the language changes. t() is a bare function, so the React
 * Compiler treats its result as fixed and would keep parts of a mounted screen in the
 * old language even after a re-render.
 */
export function LocaleScreen({ children }: PropsWithChildren) {
  const { locale } = useLocale();
  return <Fragment key={locale}>{children}</Fragment>;
}
