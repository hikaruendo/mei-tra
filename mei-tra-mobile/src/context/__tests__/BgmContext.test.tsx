import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { BgmProvider, useBgmSetting } from '../BgmContext';

const mockPlay = jest.fn();
const mockStop = jest.fn();
const mockRelease = jest.fn();
let mockPathname = '/home';
let mockGame: { game: { gamePhase: string } | null; gameResult: object | null };
jest.mock('@/lib/bgm-player', () => ({
  BgmPlayer: jest.fn(() => ({ play: mockPlay, stop: mockStop, release: mockRelease })),
}));
jest.mock('expo-router', () => ({ usePathname: () => mockPathname }));
jest.mock('@/context/GameContext', () => ({ useGame: () => mockGame }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn().mockResolvedValue(undefined),
}));

let setting: ReturnType<typeof useBgmSetting>;
function Capture() {
  const value = useBgmSetting();
  React.useEffect(() => { setting = value; });
  return null;
}
let changeAppState: (state: AppStateStatus) => void;
let renderer: { update: (element: React.ReactElement) => void; unmount: () => void };
const tree = () => <BgmProvider><Capture /></BgmProvider>;
const mount = () => act(async () => { renderer = TestRenderer.create(tree()) as unknown as typeof renderer; });
const update = () => act(async () => renderer.update(tree()));

beforeEach(() => {
  jest.clearAllMocks();
  mockPathname = '/home';
  mockGame = { game: null, gameResult: null };
  jest.mocked(AsyncStorage.getItem).mockResolvedValue(null);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    changeAppState = listener as typeof changeAppState;
    return { remove: jest.fn() } as never;
  });
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  jest.restoreAllMocks();
});

it('follows the player from the home to the end of a match', async () => {
  await mount();
  expect(mockPlay).toHaveBeenLastCalledWith('home');
  mockPathname = '/rooms';
  await update();
  expect(mockPlay).toHaveBeenLastCalledWith('lobby');
  mockPathname = '/room/a';
  mockGame = { game: { gamePhase: 'waiting' }, gameResult: null };
  await update();
  expect(mockPlay).toHaveBeenLastCalledWith('lobby');
  mockGame = { game: { gamePhase: 'blow' }, gameResult: null };
  await update();
  expect(mockPlay).toHaveBeenLastCalledWith('match');
  const calls = mockPlay.mock.calls.length;
  mockGame = { game: { gamePhase: 'play' }, gameResult: null };
  await update();
  expect(mockPlay).toHaveBeenCalledTimes(calls);
  mockGame = { game: { gamePhase: 'play' }, gameResult: {} };
  await update();
  expect(mockPlay).toHaveBeenLastCalledWith(null);
});

it('never starts when music was turned off, and keeps a new choice', async () => {
  jest.mocked(AsyncStorage.getItem).mockResolvedValue('off');
  await mount();
  expect(mockPlay).not.toHaveBeenCalledWith('home');
  expect(setting.enabled).toBe(false);
  await act(async () => setting.setEnabled(true));
  expect(mockPlay).toHaveBeenLastCalledWith('home');
  expect(AsyncStorage.setItem).toHaveBeenLastCalledWith('meitra.bgm', 'on');
  await act(async () => setting.setEnabled(false));
  expect(mockPlay).toHaveBeenLastCalledWith(null);
  expect(AsyncStorage.setItem).toHaveBeenLastCalledWith('meitra.bgm', 'off');
});

it('stops in the background and comes back, but plays on under system overlays', async () => {
  await mount();
  const calls = mockPlay.mock.calls.length;
  await act(async () => changeAppState('inactive'));
  await act(async () => changeAppState('active'));
  expect(mockStop).not.toHaveBeenCalled();
  expect(mockPlay).toHaveBeenCalledTimes(calls);
  await act(async () => changeAppState('background'));
  expect(mockStop).toHaveBeenCalledTimes(1);
  await act(async () => changeAppState('active'));
  expect(mockPlay).toHaveBeenCalledTimes(calls + 1);
  expect(mockPlay).toHaveBeenLastCalledWith('home');
});
