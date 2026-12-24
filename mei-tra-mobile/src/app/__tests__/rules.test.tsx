import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';

import RuleSettingsScreen from '../rules';
import { t } from '@/i18n';

jest.mock('expo-router', () => ({ Redirect: () => null, useRouter: () => ({ push: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: jest.requireActual('react-native').View }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn().mockResolvedValue(null), setItem: jest.fn() }));
jest.mock('@/lib/profile-api', () => ({ updateProfile: jest.fn() }));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'viewer', isAnonymous: true, email: null, profile: null }, loading: false }),
}));
let mockStrengths: string[];
jest.mock('@/context/GameContext', () => ({ useGame: () => ({ comStrengths: mockStrengths }) }));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));

type Node = { children: (Node | string)[] };
const textOf = (n: Node | string): string => typeof n === 'string' ? n : n.children.map(textOf).join('');

it.each([[['normal'], false], [['normal', 'strong'], true]])(
  'shows the computer strengths only when the server offers them (%j)',
  async (strengths, shown) => {
    mockStrengths = strengths;
    let view!: { root: { findAllByType: (type: unknown) => Node[] }; unmount: () => void };
    await act(async () => { view = TestRenderer.create(<RuleSettingsScreen />) as unknown as typeof view; });
    expect(view.root.findAllByType(Text).map(textOf).includes(t('menu.ruleCom'))).toBe(shown);
    await act(async () => view.unmount());
  },
);
