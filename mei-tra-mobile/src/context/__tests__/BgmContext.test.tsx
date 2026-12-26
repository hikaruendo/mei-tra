import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { BgmProvider, useBgmSetting } from '../BgmContext';

const mockPlay = jest.fn();
const mockStop = jest.fn();
const mockRelease = jest.fn();
let mockPathname = '/home';
let mockGame: { game: { gamePhase: string; roundSettlement?: object; pointsToWin: number; teamScores: Record<number, { play: number; total: number }> } | null; gameResult: object | null };
let mockAuth: { user: { profile: { sound: boolean } | null } | null; loading: boolean };
jest.mock('@/context/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('@/lib/bgm-player', () => ({
  BgmPlayer: jest.fn(() => ({ play: mockPlay, stop: mockStop, release: mockRelease })),
}));
jest.mock('expo-router', () => ({ usePathname: () => mockPathname }));
jest.mock('@/context/GameContext', () => ({ useGame: () => mockGame }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn().mockResolvedValue(undefined),
}));

const game = (gamePhase: string, first = 0, second = 0) => ({
  gamePhase, pointsToWin: 5, teamScores: { 0: { play: 0, total: first }, 1: { play: 0, total: second } },
});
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
  mockAuth = { user: { profile: { sound: true } }, loading: false };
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
  mockGame = { game: game('waiting'), gameResult: null };
  await update();
  expect(mockPlay).toHaveBeenLastCalledWith('lobby');
  mockGame = { game: game('blow'), gameResult: null };
  await update();
  expect(mockPlay).toHaveBeenLastCalledWith('match');
  const calls = mockPlay.mock.calls.length;
  mockGame = { game: game('play'), gameResult: null };
  await update();
  expect(mockPlay).toHaveBeenCalledTimes(calls);
  mockGame = { game: game('play'), gameResult: {} };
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

it('stays off for players who had already turned sound off', async () => {
  mockAuth = { user: { profile: null }, loading: false };
  await mount();
  expect(mockPlay).not.toHaveBeenCalledWith('home');
  mockAuth = { user: { profile: { sound: false } }, loading: false };
  await update();
  expect(mockPlay).not.toHaveBeenCalledWith('home');
  expect(setting.enabled).toBe(false);
  expect(AsyncStorage.setItem).toHaveBeenLastCalledWith('meitra.bgm', 'off');
});

it('waits for the session, then plays on the sign-in screen', async () => {
  mockAuth = { user: null, loading: true };
  await mount();
  expect(mockPlay).not.toHaveBeenCalledWith('home');
  mockAuth = { user: null, loading: false };
  await update();
  expect(mockPlay).toHaveBeenLastCalledWith('home');
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});

it('stops in the background and restarts on return, even within one render', async () => {
  await mount();
  await act(async () => changeAppState('inactive'));
  expect(mockStop).not.toHaveBeenCalled();
  const calls = mockPlay.mock.calls.length;
  await act(async () => {
    changeAppState('background');
    changeAppState('active');
  });
  expect(mockStop).toHaveBeenCalledTimes(1);
  expect(mockPlay).toHaveBeenCalledTimes(calls + 1);
  expect(mockPlay).toHaveBeenLastCalledWith('home');
});

it('starts nothing in the background, and the current track on return', async () => {
  await mount();
  await act(async () => changeAppState('background'));
  const calls = mockPlay.mock.calls.length;
  mockPathname = '/rooms';
  await update();
  expect(mockPlay).toHaveBeenCalledTimes(calls);
  await act(async () => changeAppState('active'));
  expect(mockPlay).toHaveBeenLastCalledWith('lobby');
});

it('keeps the reach music for the round itself, after the scores have been read', async () => {
  mockPathname = '/room/a';
  mockGame = { game: game('play', 3, 2), gameResult: null };
  await mount();
  expect(mockPlay).toHaveBeenLastCalledWith('match');
  // The scores arrive just before the phase changes.
  mockGame = { game: { ...game('play', 3, 4), roundSettlement: {} }, gameResult: null };
  await update();
  expect(mockPlay).toHaveBeenLastCalledWith('settlement');
  mockGame = { game: { ...game('round-end', 3, 4), roundSettlement: {} }, gameResult: null };
  await update();
  expect(mockPlay).toHaveBeenLastCalledWith('settlement');
  mockGame = { game: game('blow', 3, 4), gameResult: null };
  await update();
  expect(mockPlay).toHaveBeenLastCalledWith('match-reach');
  mockGame = { game: { ...game('round-end', 4, 4), roundSettlement: {} }, gameResult: null };
  await update();
  expect(mockPlay).toHaveBeenLastCalledWith('settlement');
  mockGame = { game: game('blow', 4, 4), gameResult: null };
  await update();
  expect(mockPlay).toHaveBeenLastCalledWith('match-reach');
  expect(mockPlay.mock.calls.filter(([track]) => track === 'match-reach')).toHaveLength(2);
});

it.each([
  [3.5, 'match'],
  [4, 'match-reach'],
  [4.5, 'match-reach'],
])('plays for a team at %s of 5 points: %s', async (total, track) => {
  mockPathname = '/room/a';
  mockGame = { game: game('blow', total), gameResult: null };
  await mount();
  expect(mockPlay).toHaveBeenLastCalledWith(track);
});
