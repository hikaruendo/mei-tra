import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { StyleSheet } from 'react-native';

import HomeScreen from '../home';
import { t } from '@/i18n';

const mockPush = jest.fn();
let mockUser: Record<string, unknown> | null;
let mockGame: Record<string, unknown>;
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  const router = { push: (...args: unknown[]) => mockPush(...args), dismissTo: jest.fn() };
  return {
    Redirect: ({ href }: { href: string }) => {
      const { View } = jest.requireActual('react-native');
      return <View testID={`redirect:${href}`} />;
    },
    useRouter: () => router,
    useFocusEffect: (callback: () => void) => useEffect(() => callback(), [callback]),
  };
});
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: jest.requireActual('react-native').View }));
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, loading: false }) }));
jest.mock('@/context/GameContext', () => ({ useGame: () => mockGame }));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));
jest.mock('@/components/settings/GameLogNotice', () => ({ GameLogNotice: () => null }));
jest.mock('@/components/support/SupportWidget', () => ({
  SupportWidget: ({ launcherStyle }: { launcherStyle: object }) => {
    const { View } = jest.requireActual('react-native');
    return <View style={launcherStyle} testID="support" />;
  },
}));

type Node = { type: unknown; props: Record<string, never> & { onPress: () => void; onLayout: (event: unknown) => void; style: object } };
let view: { root: { findAllByProps: (props: Record<string, unknown>) => Node[]; findAll: (test: (node: Node) => boolean) => Node[] }; unmount: () => void };
const render = async () => {
  await act(async () => { view = TestRenderer.create(<HomeScreen />) as unknown as typeof view; });
};
const press = (props: Record<string, unknown>) => {
  const node = view.root.findAllByProps(props).find((item) => typeof item.props.onPress === 'function')!;
  act(() => node.props.onPress());
};

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { id: 'viewer', email: 'viewer@example.com', profile: { displayName: 'Player' } };
  mockGame = { currentRoom: null, game: null, connectionStatus: 'connected', refreshRooms: jest.fn(), clearFeedback: jest.fn() };
});
afterEach(async () => { await act(async () => view?.unmount()); });

it('goes to the play screen from START', async () => {
  await render();
  expect(mockPush).not.toHaveBeenCalled();
  press({ testID: 'home-start' });
  expect(mockPush).toHaveBeenCalledWith('/rooms');
});

it('still starts from a screen reader after START was slid', async () => {
  jest.useFakeTimers();
  try {
    await render();
    const slider = view.root.findAll((node) => 'onResponderGrant' in node.props && 'onMoveShouldSetResponder' in node.props)[0];
    const handlers = slider.props as unknown as Record<string, (event: unknown) => void>;
    const event = {
      nativeEvent: { touches: [] },
      touchHistory: { touchBank: [], numberActiveTouches: 0, indexOfSingleActiveTouch: -1, mostRecentTimeStamp: 0 },
    };
    act(() => { handlers.onResponderGrant(event); handlers.onResponderRelease(event); });
    // The click a browser sends right after the drag is not a press.
    press({ testID: 'home-start' });
    expect(mockPush).not.toHaveBeenCalled();
    // A screen reader calls onPress alone, with no press-in before it.
    act(() => { jest.runOnlyPendingTimers(); });
    press({ testID: 'home-start' });
    expect(mockPush).toHaveBeenCalledWith('/rooms');
  } finally {
    jest.useRealTimers();
  }
});

it('opens every menu screen and says which ones are not built yet', async () => {
  await render();
  const planned = (key: string) => t('menu.plannedItem', { name: t(`menu.items.${key}`) });
  const entries = [
    [planned('collection'), '/collection'],
    [t('menu.items.ranking'), '/leaderboard'],
    [t('menu.items.friends'), '/friends'],
    [t('menu.items.records'), '/records'],
    [t('menu.items.rules'), '/rules'],
    [t('menu.items.options'), '/settings'],
    [planned('shop'), '/shop'],
  ];
  for (const [label, route] of entries) {
    press({ accessibilityLabel: label });
    expect(mockPush).toHaveBeenLastCalledWith(route);
  }
});

it.each([
  ['a room', { currentRoom: { id: 'room-1' } }],
  ['a game restored before its room', { game: { roomId: 'room-1' } }],
])('opens %s the server put the player back in', async (_name, state) => {
  Object.assign(mockGame, state);
  await render();
  expect(mockPush).toHaveBeenCalledWith('/room/current');
  expect(view.root.findAllByProps({ testID: 'support' })).toHaveLength(0);
});

it('keeps the support button above the menu bar', async () => {
  await render();
  const bar = view.root.findAll((node) => typeof node.props.onLayout === 'function'
    && 'borderTopWidth' in (StyleSheet.flatten(node.props.style) ?? {}))[0];
  act(() => bar.props.onLayout({ nativeEvent: { layout: { height: 130 } } }));
  const support = view.root.findAllByProps({ testID: 'support' })[0];
  expect(StyleSheet.flatten(support.props.style)).toMatchObject({ bottom: 140 });
});

it('sends a signed-out visitor to sign in', async () => {
  mockUser = null;
  await render();
  expect(view.root.findAllByProps({ testID: 'redirect:/sign-in' }).length).toBeGreaterThan(0);
});
