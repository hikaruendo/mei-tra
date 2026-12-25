import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Modal, StyleSheet } from 'react-native';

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
jest.mock('@/context/LocaleContext', () => ({ useLocale: () => ({ locale: 'ja' }) }));
jest.mock('@/components/settings/GameLogNotice', () => ({ GameLogNotice: () => null }));
let mockSupport = { available: true, known: true, hasUpdates: false };
jest.mock('@/hooks/useSupportUpdates', () => ({ useSupportUpdates: () => mockSupport }));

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
  mockSupport = { available: true, known: true, hasUpdates: false };
  mockUser = { id: 'viewer', email: 'viewer@example.com', profile: { displayName: 'Player' } };
  mockGame = { currentRoom: null, game: null, connectionStatus: 'connected', refreshRooms: jest.fn(), clearFeedback: jest.fn() };
});
afterEach(async () => { await act(async () => view?.unmount()); });

const choiceVisible = () => view.root.findAll((node) => node.type === Modal)[0].props.visible as unknown as boolean;

it.each([
  ['start-play', '/rooms'],
  ['start-tutorial', '/tutorial'],
])('offers a match and the tutorial after Start (%s)', async (testID, route) => {
  await render();
  expect(choiceVisible()).toBe(false);
  press({ testID: 'home-start' });
  expect(choiceVisible()).toBe(true);
  expect(mockPush).not.toHaveBeenCalled();
  press({ testID });
  expect(mockPush).toHaveBeenCalledWith(route);
  expect(choiceVisible()).toBe(false);
});

it('closes the choice without leaving, and when a room comes back', async () => {
  await render();
  press({ testID: 'home-start' });
  press({ testID: 'start-close' });
  expect(choiceVisible()).toBe(false);
  expect(mockPush).not.toHaveBeenCalled();
  press({ testID: 'home-start' });
  Object.assign(mockGame, { currentRoom: { id: 'room-1' } });
  const refresh = () => act(async () => (view as unknown as { update: (node: React.ReactNode) => void }).update(<HomeScreen />));
  await refresh();
  expect(choiceVisible()).toBe(false);
  // Leaving the room must not bring the choice back.
  mockGame.currentRoom = null;
  await refresh();
  expect(choiceVisible()).toBe(false);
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
    expect(choiceVisible()).toBe(false);
    // A screen reader calls onPress alone, with no press-in before it.
    act(() => { jest.runOnlyPendingTimers(); });
    press({ testID: 'home-start' });
    expect(choiceVisible()).toBe(true);
  } finally {
    jest.useRealTimers();
  }
});

it('opens every menu screen', async () => {
  await render();
  const entries = [
    [t('menu.items.ranking'), '/leaderboard'],
    [t('menu.items.records'), '/records'],
    [t('menu.items.rules'), '/rules'],
    [t('menu.items.chat'), '/settings/support'],
    [t('menu.items.options'), '/settings'],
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
});

it('marks the AI chat when a conversation has news', async () => {
  await render();
  expect(view.root.findAllByProps({ testID: 'support-update-dot' })).toHaveLength(0);
  await act(async () => view.unmount());
  mockSupport.hasUpdates = true;
  await render();
  expect(view.root.findAllByProps({ testID: 'support-update-dot' }).length).toBeGreaterThan(0);
  press({ accessibilityLabel: `${t('menu.items.chat')}: ${t('support.statusUpdated')}` });
  expect(mockPush).toHaveBeenLastCalledWith('/settings/support');
});

it.each([
  ['hides the AI chat once the server says it is off', true, 0],
  ['keeps the AI chat while the server has not answered', false, 1],
])('%s', async (_name, known, count) => {
  mockSupport = { available: false, known, hasUpdates: false };
  await render();
  const entries = view.root.findAllByProps({ accessibilityLabel: t('menu.items.chat'), accessibilityRole: 'button' });
  expect(Math.min(entries.length, 1)).toBe(count);
});

it('sends a signed-out visitor to sign in', async () => {
  mockUser = null;
  await render();
  expect(view.root.findAllByProps({ testID: 'redirect:/sign-in' }).length).toBeGreaterThan(0);
});

it('gives the start track and the name plate the width of the cushion cloth', async () => {
  await render();
  const widthAround = (props: Record<string, unknown>) => {
    let node = view.root.findAllByProps(props)[0] as unknown as { props: { style?: unknown }; parent: typeof node | null };
    while (node.parent) {
      const { width, aspectRatio } = (StyleSheet.flatten(node.props.style as never) ?? {}) as { width?: unknown; aspectRatio?: number };
      if (typeof width === 'number' && width >= 240) return aspectRatio ? width * 0.877 : width;
      node = node.parent;
    }
    return null;
  };
  const cloth = widthAround({ accessibilityLabel: t('common.logo') });
  expect(cloth).not.toBeNull();
  expect(widthAround({ testID: 'home-start' })).toBeCloseTo(cloth!);
  expect(widthAround({ children: 'Player' })).toBeCloseTo(cloth!);
});
