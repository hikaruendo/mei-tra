import { memo, type ReactNode } from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { MenuGate } from '../MenuGate';
import { getLocale, setLocale, t, type SupportedLocale } from '@/i18n';

let mockLocale: SupportedLocale = 'ja';
const mockUser = { id: 'viewer' };
jest.mock('expo-router', () => ({ Redirect: () => null, useRouter: () => ({ dismissTo: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: jest.requireActual('react-native').View }));
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, loading: false }) }));
jest.mock('@/context/LocaleContext', () => ({ useLocale: () => ({ locale: mockLocale }) }));

// Stands in for a part that the React Compiler keeps, which Jest does not run.
const Kept = memo(function Kept() {
  return <Text>{t('menu.close')}</Text>;
});

it('shows kept parts in the new language after a switch', async () => {
  const before = getLocale();
  const gate = () => <MenuGate>{() => <Kept />}</MenuGate>;
  let view!: {
    root: { findByType: (type: unknown) => { props: { children: string } } };
    update: (node: ReactNode) => void;
    unmount: () => void;
  };
  try {
    setLocale('ja');
    await act(async () => { view = TestRenderer.create(gate()) as unknown as typeof view; });
    const japanese = view.root.findByType(Text).props.children;
    mockLocale = 'en';
    setLocale('en');
    await act(async () => view.update(gate()));
    expect(view.root.findByType(Text).props.children).toBe(t('menu.close'));
    expect(t('menu.close')).not.toBe(japanese);
  } finally {
    await act(async () => view.unmount());
    setLocale(before);
  }
});
