import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';

import DocsScreen from '../settings/docs';
import { setLocale, t, type SupportedLocale } from '@/i18n';

jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn(), canGoBack: () => false, replace: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: jest.requireActual('react-native').View }));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));

type Node = { children: (Node | string)[] };
const textOf = (n: Node | string): string => typeof n === 'string' ? n : n.children.map(textOf).join('');

afterEach(() => setLocale('ja'));

it.each<[SupportedLocale, string, string]>([
  ['ja', '吹き始めと吹き上げ', '反時計回りに1人ずつ移ります'],
  ['en', 'First and last bidder', 'both roles move one seat counterclockwise'],
])('explains who bids first and how it moves each round (%s)', async (locale, title, move) => {
  setLocale(locale);
  let view!: { root: { findAllByType: (type: unknown) => Node[] }; unmount: () => void };
  await act(async () => { view = TestRenderer.create(<DocsScreen />) as unknown as typeof view; });
  const shown = view.root.findAllByType(Text).map(textOf);
  expect(shown).toContain(title);
  expect(shown).toContain(t('rules.bidOrderBody'));
  expect(shown.some((text) => text.includes(move))).toBe(true);
  await act(async () => view.unmount());
});
