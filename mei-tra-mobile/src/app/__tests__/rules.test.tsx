import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text, TextInput } from 'react-native';

import RulesScreen from '../rules';
import { t } from '@/i18n';

jest.mock('expo-router', () => ({ Redirect: () => null, useRouter: () => ({ push: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: jest.requireActual('react-native').View }));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'viewer', isAnonymous: true, email: null, profile: null }, loading: false }),
}));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));

type Node = { children: (Node | string)[] };
const textOf = (n: Node | string): string => typeof n === 'string' ? n : n.children.map(textOf).join('');

it('explains every difference between the modes and leaves the settings to the room form', async () => {
  let view!: { root: { findAllByType: (type: unknown) => Node[] }; unmount: () => void };
  await act(async () => { view = TestRenderer.create(<RulesScreen />) as unknown as typeof view; });
  const shown = view.root.findAllByType(Text).map(textOf);
  for (const topic of ['hints', 'controls', 'wrongSuit', 'negri', 'fourJack', 'joker', 'chombo', 'open'] as const) {
    expect(shown).toContain(t(`menu.modeDifference.${topic}.normal`));
    expect(shown).toContain(t(`menu.modeDifference.${topic}.pro`));
  }
  expect(view.root.findAllByType(TextInput)).toHaveLength(0);
  await act(async () => view.unmount());
});
