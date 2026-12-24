import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';

import CollectionScreen from '../collection';
import FriendsScreen from '../friends';
import RuleSettingsScreen from '../rules';
import ShopScreen from '../shop';
import { setLocale, t } from '@/i18n';

jest.mock('expo-router', () => ({ Redirect: () => null, useRouter: () => ({ push: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: jest.requireActual('react-native').View }));
jest.mock('@/lib/profile-api', () => ({ updateProfile: jest.fn() }));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'viewer', isAnonymous: true, email: null, profile: null }, loading: false }),
}));
let mockStrengths = ['normal'];
jest.mock('@/context/GameContext', () => ({ useGame: () => ({ comStrengths: mockStrengths }) }));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));

type Node = { children: (Node | string)[]; props: { onPress?: () => void } };
let view: { root: { findAllByType: (type: unknown) => Node[]; findAllByProps: (props: Record<string, unknown>) => Node[] }; unmount: () => void };
const textOf = (n: Node | string): string => typeof n === 'string' ? n : n.children.map(textOf).join('');
const text = () => view.root.findAllByType(Text).map(textOf).join('\n');
const render = async (element: React.ReactElement) => {
  await act(async () => { view = TestRenderer.create(element) as unknown as typeof view; });
};
const pressTab = (index: number) => {
  const tabs = view.root.findAllByProps({ accessibilityRole: 'tab' }).filter((node) => node.props.onPress);
  act(() => tabs[index].props.onPress!());
};

afterEach(async () => { await act(async () => view?.unmount()); setLocale('ja'); });

it.each([['collection', CollectionScreen], ['shop', ShopScreen], ['friends', FriendsScreen], ['rules', RuleSettingsScreen]] as const)(
  'marks what is missing on the %s screen in both languages', async (_name, Screen) => {
    for (const locale of ['ja', 'en'] as const) {
      setLocale(locale);
      await render(<Screen />);
      expect(text()).toContain(t('menu.planned'));
      await act(async () => view.unmount());
    }
  },
);

it('offers no price or purchase while there are no in-app purchases', async () => {
  await render(<ShopScreen />);
  expect(text()).not.toMatch(/円|¥|購入|復元/);
  const buttons = view.root.findAllByProps({ accessibilityRole: 'button' }).filter((node) => node.props.onPress);
  expect(new Set(buttons.map(textOf))).toEqual(new Set([t('settings.back')]));
});

it('says where blocked players can be managed until the list is here', async () => {
  await render(<FriendsScreen />);
  pressTab(1);
  expect(text()).toContain(t('menu.blockedPlanned'));
  expect(text()).not.toContain(t('menu.friendsPlanned'));
});

it.each([[['normal'], false], [['normal', 'strong'], true]])(
  'shows the computer strengths on the rules screen only when the server offers them (%j)',
  async (strengths, shown) => {
    mockStrengths = strengths;
    await render(<RuleSettingsScreen />);
    expect(text().includes(t('menu.ruleCom'))).toBe(shown);
  },
);
