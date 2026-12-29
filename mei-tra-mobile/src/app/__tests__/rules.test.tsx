import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { StyleSheet, Text, TextInput } from 'react-native';

import RulesScreen from '../rules';
import { t } from '@/i18n';

jest.mock('expo-router', () => ({ Redirect: () => null, useRouter: () => ({ push: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: jest.requireActual('react-native').View }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn().mockResolvedValue(null), setItem: jest.fn() }));
jest.mock('@/lib/profile-api', () => ({ updateProfile: jest.fn() }));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'viewer', isAnonymous: true, email: null, profile: null }, loading: false }),
}));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));

type Node = { children: (Node | string)[]; props: { style?: never } };
const textOf = (n: Node | string): string => typeof n === 'string' ? n : n.children.map(textOf).join('');

it('explains every difference between the modes and offers the default points to win', async () => {
  let view!: { root: { findAllByType: (type: unknown) => Node[] }; unmount: () => void };
  await act(async () => { view = TestRenderer.create(<RulesScreen />) as unknown as typeof view; });
  const shown = view.root.findAllByType(Text).map(textOf);
  for (const topic of ['summary', 'hints', 'controls', 'wrongSuit', 'negri', 'fourJack', 'joker', 'chombo', 'open'] as const) {
    expect(shown).toContain(t(`menu.modeDifference.${topic}.normal`));
    expect(shown).toContain(t(`menu.modeDifference.${topic}.pro`));
  }
  const labelColors = (label: string) => new Set(
    view.root.findAllByType(Text).filter((n) => textOf(n) === label)
      .map((n) => (StyleSheet.flatten(n.props.style) as { backgroundColor?: string }).backgroundColor),
  );
  const [normal, pro] = [labelColors(t('rooms.createNormal')), labelColors(t('rooms.createPro'))];
  expect([normal.size, pro.size]).toEqual([1, 1]);
  expect([...normal, ...pro]).not.toContain(undefined);
  expect([...normal]).not.toEqual([...pro]);
  expect(view.root.findAllByType(TextInput)).toHaveLength(1);
  expect(shown).toContain(t('settings.defaultVictoryPoints'));
  await act(async () => view.unmount());
});
