import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import type { LeaderboardResponse } from '@meitra/contracts/leaderboard';
import LeaderboardScreen from '../leaderboard';
import { setLocale, t } from '@/i18n';

let mockGuest = false;
let mockLeaderboard: LeaderboardResponse;
jest.mock('expo-router', () => ({ Redirect: () => null, useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }));
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'viewer', isAnonymous: mockGuest }, loading: false, getAccessToken: jest.fn() }) }));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));
jest.mock('@/hooks/useLeaderboard', () => ({ useLeaderboard: () => ({ leaderboard: mockLeaderboard, isLoading: false, hasError: false }) }));
jest.mock('@/components/settings/SettingsScaffold', () => ({ SettingsScaffold: ({ children }: React.PropsWithChildren) => children }));
jest.mock('@/components/ui/Button', () => ({ Button: () => null }));

type Node = { children: (Node | string)[] };
type Renderer = { root: { findAllByType: (type: unknown) => Node[] }; unmount: () => void };
const textOf = (n: Node | string): string => typeof n === 'string' ? n : n.children.map(textOf).join('');
let view: Renderer;
const render = async () => {
  await act(async () => { view = TestRenderer.create(<LeaderboardScreen />) as unknown as Renderer; });
  return view.root.findAllByType(Text).map(textOf).join(' ');
};
beforeEach(() => { mockGuest = false; mockLeaderboard = { mode: 'normal', minimumGames: 1, entries: [], me: null }; });
afterEach(async () => { await act(async () => view?.unmount()); });
it.each(['ja', 'en'] as const)('does not show a one-match qualification countdown in %s', async locale => {
  setLocale(locale);
  const text = await render();
  expect(text).toContain(t('leaderboard.noGames'));
  expect(text).not.toMatch(/掲載まで|あと1対局|more to qualify|Play 1 more/);
});
it.each(['ja', 'en'] as const)('asks guests to register without a match target in %s', async locale => {
  setLocale(locale); mockGuest = true;
  const text = await render();
  expect(text).toContain(t('leaderboard.guestNote'));
  expect(text).not.toMatch(/あと|more to qualify|Play 1 more/);
});
it('keeps the rank and record for ranked players', async () => {
  mockLeaderboard.me = { userId: 'viewer', rank: 2, gamesPlayed: 4, gamesWon: 3, winRate: 75 };
  const text = await render();
  expect(text).toContain(t('leaderboard.myRank', { rank: 2, wins: 3, games: 4 }));
});
