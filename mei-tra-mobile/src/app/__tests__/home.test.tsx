import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { AccessibilityInfo, Animated, BackHandler, StyleSheet } from 'react-native';

import { CUSHION } from '@/components/menu/cushion-art';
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
const mockPlayed = jest.fn();
const mockAudioMode = jest.fn();
jest.mock('expo-audio', () => {
  const { useMemo } = jest.requireActual('react');
  return {
    useAudioPlayer: (source: unknown) => useMemo(
      () => ({ volume: 1, seekTo: async () => undefined, play: () => mockPlayed(source) }),
      [source],
    ),
    setAudioModeAsync: (mode: unknown) => mockAudioMode(mode),
  };
});
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: jest.requireActual('react-native').View }));
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, loading: false }) }));
jest.mock('@/context/GameContext', () => ({ useGame: () => mockGame }));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));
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

/** Whether the choice, and not the home, is what a finger and a screen reader reach. */
const choiceVisible = () => {
  const reached = (testID: string) => {
    const layer = view.root.findAllByProps({ testID })[0];
    return Boolean(layer) && !layer.props['aria-hidden'];
  };
  expect(reached('home-page')).toBe(!reached('start-choice'));
  return reached('start-choice');
};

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

it('closes the choice with the back button of the phone, and only then takes it', async () => {
  const listen = jest.spyOn(BackHandler, 'addEventListener');
  await render();
  expect(listen).not.toHaveBeenCalled();
  press({ testID: 'home-start' });
  const [, back] = listen.mock.lastCall!;
  act(() => { expect(back({} as never)).toBe(true); });
  expect(choiceVisible()).toBe(false);
  listen.mockRestore();
});

describe('holding a finger on the garden behind the choice', () => {
  const node = (testID: string) => view.root.findAll(({ props }) => props.testID === testID && 'onLongPress' in props)[0]
    .props as unknown as { delayLongPress: number; onLongPress: () => void; onPressOut: () => void; onPress?: () => void };
  const scrolls = () => (view.root.findAllByProps({ testID: 'start-scroll' })[0].props as unknown as { scrollEnabled: boolean }).scrollEnabled;
  let timing: jest.SpyInstance;
  const fade = () => timing.mock.calls.map(([, config]) => config).filter(({ duration }) => duration === 150).at(-1);
  beforeEach(() => { timing = jest.spyOn(Animated, 'timing'); });
  afterEach(() => { timing.mockRestore(); });

  it.each(['start-backdrop', 'start-content'])('clears the buttons until it lifts (%s)', async (testID) => {
    await render();
    press({ testID: 'home-start' });
    expect(node(testID).delayLongPress).toBe(200);
    act(() => node(testID).onLongPress());
    expect(fade()).toMatchObject({ toValue: 0 });
    // A scroll would end the hold.
    expect(scrolls()).toBe(false);
    act(() => node(testID).onPressOut());
    expect(fade()).toMatchObject({ toValue: 1 });
    expect(scrolls()).toBe(true);
    expect(choiceVisible()).toBe(true);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('still closes on a tap outside the buttons, and not on one between them', async () => {
    await render();
    press({ testID: 'home-start' });
    expect(node('start-content').onPress).toBeUndefined();
    press({ testID: 'start-backdrop' });
    expect(choiceVisible()).toBe(false);
  });
});

describe('the doors', () => {
  let timing: jest.SpyInstance;
  let loop: jest.SpyInstance;
  let finish: ((result: { finished: boolean }) => void) | undefined;
  beforeEach(() => {
    timing = jest.spyOn(Animated, 'timing').mockReturnValue({
      start: (done?: typeof finish) => { finish = done; }, stop: jest.fn(), reset: jest.fn(),
    } as never);
    loop = jest.spyOn(Animated, 'loop').mockReturnValue({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() });
  });
  afterEach(() => {
    timing.mockRestore();
    loop.mockRestore();
  });
  const slide = () => timing.mock.calls.map(([, config]) => config).filter(({ duration, toValue }) => toValue <= 1 && duration < 5000).at(-1);

  it('part after Start, and keep the choice until they have closed again', async () => {
    await render();
    press({ testID: 'home-start' });
    expect(slide()).toMatchObject({ toValue: 1, duration: 1100 });
    const touch = () => {
      const { style } = view.root.findAllByProps({ testID: 'start-choice' })[0].props;
      return (StyleSheet.flatten(style as never) as { pointerEvents?: string }).pointerEvents;
    };
    expect(touch()).toBe('none');
    act(() => finish?.({ finished: true }));
    expect(touch()).toBe('auto');
    press({ testID: 'start-close' });
    expect(touch()).toBe('none');
    expect(slide()).toMatchObject({ toValue: 0, duration: 700 });
    expect(view.root.findAllByProps({ testID: 'start-choice' })).not.toHaveLength(0);
    act(() => finish?.({ finished: true }));
    expect(view.root.findAllByProps({ testID: 'start-choice' })).toHaveLength(0);
  });

  it('open at once when the phone asks for less motion', async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true).mockResolvedValueOnce(true);
    await render();
    press({ testID: 'home-start' });
    expect(slide()).toMatchObject({ toValue: 1, duration: 0 });
  });
});

const PULL_SOUND = require('../../../assets/sounds/start/pull.mp3');
const OPEN_SOUND = require('../../../assets/sounds/start/open.mp3');

/** A finger that lands on the tassel, moves down by `dy` and `dx` aside, and lifts. */
const pullTassel = async (dy: number, dx = 0) => {
  const node = view.root.findAll(({ props }) => 'onResponderGrant' in props && 'onMoveShouldSetResponder' in props)[0];
  const handlers = node.props as unknown as Record<string, (event: unknown) => void>;
  const event = (y: number, time: number, touches: number) => ({
    nativeEvent: { touches: Array(touches).fill({}) },
    touchHistory: {
      touchBank: [{
        touchActive: true, startPageX: 0, startPageY: 0, startTimeStamp: 0,
        currentPageX: y && dx, currentPageY: y, currentTimeStamp: time,
        previousPageX: 0, previousPageY: 0, previousTimeStamp: 0,
      }],
      numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: time,
    },
  });
  await act(async () => {
    handlers.onStartShouldSetResponderCapture(event(0, 0, 1));
    handlers.onResponderGrant(event(0, 0, 1));
    if (dy) handlers.onResponderMove(event(dy, 10, 1));
    handlers.onResponderRelease(event(dy, 10, 0));
  });
};

describe('the start tassel', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  it.each([
    ['a full pull', 60, true, [PULL_SOUND, OPEN_SOUND]],
    ['a short pull', 20, false, [PULL_SOUND]],
    ['a tap', 0, false, []],
    ['a push upwards', -60, false, []],
    ['a swipe that only drifts down', 50, false, [PULL_SOUND], 120],
  ])('answers %s', async (_name, dy, starts, sounds, dx = 0) => {
    await render();
    await pullTassel(dy, dx);
    expect(choiceVisible()).toBe(starts);
    expect(mockPlayed.mock.calls.flat()).toEqual(sounds);
  });

  describe('moving by itself', () => {
    // The tassel's dip and the wind that carries the petals.
    const motion = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
    const petals = () => view.root.findAll(({ props }) => /^petals-/.test(props.testID)).length > 0;
    let loop: jest.SpyInstance;
    let listeners: ((reduced: boolean) => void)[];
    const changeReduced = (reduced: boolean) => act(() => listeners.forEach((listener) => listener(reduced)));
    beforeEach(() => {
      listeners = [];
      loop = jest.spyOn(Animated, 'loop').mockReturnValue(motion);
      const listen = ((_name: string, listener: (typeof listeners)[number]) => {
        listeners.push(listener);
        return { remove: jest.fn() };
      }) as never;
      jest.mocked(AccessibilityInfo.addEventListener).mockImplementationOnce(listen).mockImplementationOnce(listen);
    });
    afterEach(() => { loop.mockRestore(); });

    it('goes on until the phone asks for less motion, and comes back after', async () => {
      await render();
      expect(motion.start).toHaveBeenCalledTimes(2);
      expect(petals()).toBe(true);
      motion.stop.mockClear();
      changeReduced(true);
      expect(motion.stop).toHaveBeenCalledTimes(2);
      expect(motion.start).toHaveBeenCalledTimes(2);
      expect(petals()).toBe(false);
      changeReduced(false);
      expect(motion.start).toHaveBeenCalledTimes(4);
      expect(petals()).toBe(true);
    });

    it('never begins with less motion on', async () => {
      jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true).mockResolvedValueOnce(true);
      await render();
      expect(motion.start).not.toHaveBeenCalled();
      expect(petals()).toBe(false);
    });

    it('begins again from the top, as a loop repeats from where it began', async () => {
      const setValue = jest.spyOn(Animated.Value.prototype, 'setValue');
      await render();
      setValue.mockClear();
      changeReduced(false);
      expect(setValue.mock.calls).toEqual([[0], [0]]);
      setValue.mockRestore();
    });

    it.each([
      ['a pull', () => pullTassel(20)],
      ['a start without a pull', async () => press({ testID: 'home-start' })],
    ])('leaves only the petals after %s', async (_name, use) => {
      await render();
      await use();
      motion.start.mockClear();
      changeReduced(false);
      expect(motion.start).toHaveBeenCalledTimes(1);
      expect(petals()).toBe(true);
    });
  });

  it('keeps the page still under the pull, unless the page needs to scroll', async () => {
    await render();
    const page = () => view.root.findAllByProps({ testID: 'home-scroll' })[0].props as unknown as {
      bounces: boolean; scrollEnabled: boolean;
      onLayout: (event: unknown) => void; onContentSizeChange: (width: number, height: number) => void;
    };
    const reach = () => {
      const row = view.root.findAll(({ props }) => Number((StyleSheet.flatten(props.style as never) as { marginTop?: number })?.marginTop) < 0);
      return row.length > 0;
    };
    const fit = (content: number) => act(() => {
      page().onLayout({ nativeEvent: { layout: { height: 600 } } });
      page().onContentSizeChange(390, content);
    });
    fit(600);
    expect(page()).toMatchObject({ bounces: false, scrollEnabled: false });
    expect(reach()).toBe(true);
    // On a small screen the cushion is what scrolls it.
    fit(700);
    expect(page()).toMatchObject({ bounces: false, scrollEnabled: true });
    expect(reach()).toBe(false);
  });

  it('leaves the music of the app and the phone playing', async () => {
    await render();
    expect(mockAudioMode).toHaveBeenCalledWith(expect.objectContaining({ interruptionMode: 'mixWithOthers', playsInSilentMode: false }));
  });

  it('stays silent with the sound effects off', async () => {
    mockUser = { ...mockUser, profile: { displayName: 'Player', sound: false } };
    await render();
    await pullTassel(60);
    expect(choiceVisible()).toBe(true);
    expect(mockPlayed).not.toHaveBeenCalled();
  });

  it('starts from VoiceOver, which sends a touch unless the tap is handled', async () => {
    await render();
    const button = view.root.findAll(({ props }) => props.testID === 'home-start' && 'onAccessibilityTap' in props)[0];
    act(() => (button.props as unknown as { onAccessibilityTap: () => void }).onAccessibilityTap());
    expect(choiceVisible()).toBe(true);
  });

  it('still starts from a screen reader after a touch', async () => {
    await render();
    await pullTassel(0);
    // The click a browser sends right after the touch is not a press.
    press({ testID: 'home-start' });
    expect(choiceVisible()).toBe(false);
    // A screen reader calls onPress alone, with no touch before it.
    act(() => { jest.runOnlyPendingTimers(); });
    press({ testID: 'home-start' });
    expect(choiceVisible()).toBe(true);
  });
});

it('opens every menu screen', async () => {
  await render();
  const entries = [
    [t('menu.items.ranking'), '/leaderboard'],
    [t('menu.items.profile'), '/settings/profile'],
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

it('gives the start tassel and the name plate the width of the cushion cloth', async () => {
  await render();
  const widthAround = (props: Record<string, unknown>) => {
    let node = view.root.findAllByProps(props)[0] as unknown as { props: { style?: unknown }; parent: typeof node | null };
    while (node.parent) {
      const { width } = (StyleSheet.flatten(node.props.style as never) ?? {}) as { width?: unknown };
      if (typeof width === 'number' && width >= 240) return width;
      node = node.parent;
    }
    return null;
  };
  const cushion = widthAround({ accessibilityLabel: t('common.logo') });
  expect(cushion).not.toBeNull();
  const cloth = cushion! / CUSHION.width;
  expect(widthAround({ testID: 'home-start' })).toBeCloseTo(cloth);
  expect(widthAround({ children: 'Player' })).toBeCloseTo(cloth);
});
