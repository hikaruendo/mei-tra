import { memo, type ReactNode } from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { LocaleScreen } from '../LocaleScreen';
import { getLocale, setLocale, t, type SupportedLocale } from '@/i18n';

let mockLocale: SupportedLocale = 'ja';
jest.mock('@/context/LocaleContext', () => ({ useLocale: () => ({ locale: mockLocale }) }));

// Stands in for a part that the React Compiler keeps, which Jest does not run.
const Kept = memo(function Kept() {
  return <Text>{t('menu.close')}</Text>;
});

it('shows kept parts in the new language after a switch', async () => {
  const before = getLocale();
  const screen = <Kept />;
  const layout = () => <LocaleScreen>{screen}</LocaleScreen>;
  let view!: {
    root: { findByType: (type: unknown) => { props: { children: string } } };
    update: (node: ReactNode) => void;
    unmount: () => void;
  };
  try {
    setLocale('ja');
    await act(async () => { view = TestRenderer.create(layout()) as unknown as typeof view; });
    const japanese = view.root.findByType(Text).props.children;
    mockLocale = 'en';
    setLocale('en');
    await act(async () => view.update(layout()));
    expect(view.root.findByType(Text).props.children).toBe(t('menu.close'));
    expect(t('menu.close')).not.toBe(japanese);
  } finally {
    await act(async () => view.unmount());
    setLocale(before);
  }
});
