import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import type { PublicPlayerProfileDto } from '@meitra/contracts/profile';
import type { MobileAuthUser, MobileUserProfile } from '@/types/auth';
import { ProfileRecords } from '../ProfileRecords';
import type { PlayerTitlesState } from '@/hooks/usePlayerTitles';
import { t } from '@/i18n';

let mockProfile: MobileUserProfile | null;
let mockGuest: boolean;
let mockHumanRecords: { profile: PublicPlayerProfileDto | null; loading: boolean; error: 'notFound' | 'error' | null };
const mockRefresh = jest.fn().mockResolvedValue(undefined);
jest.mock('expo-router', () => ({
  Redirect: () => null,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useFocusEffect: (callback: () => void) => {
    const React = jest.requireActual('react');
    React.useEffect(callback, [callback]);
  },
}));
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ getAccessToken: jest.fn(), refreshProfile: mockRefresh }) }));
jest.mock('@/context/GameContext', () => ({ useGame: () => ({ connectionStatus: 'connected', refreshRooms: jest.fn() }) }));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));
jest.mock('@/components/settings/SettingsScaffold', () => ({
  SettingsCard: ({ children }: React.PropsWithChildren) => children,
  SettingsLinkRow: () => null,
}));
jest.mock('@/components/titles/PlayerTitlesCard', () => ({
  PlayerTitlesCard: () => {
    const { Text } = jest.requireActual('react-native');
    return <Text testID="titles-card">titles</Text>;
  },
}));
jest.mock('@/hooks/usePublicPlayerProfile', () => ({ usePublicPlayerProfile: () => mockHumanRecords }));

type Node = { props: Record<string, unknown>; children: (Node | string)[] };
type Renderer = { root: { findAllByType: (type: unknown) => Node[]; findAllByProps: (props: Record<string, unknown>) => Node[] }; unmount: () => void };
const textOf = (n: Node | string): string => typeof n === 'string' ? n : n.children.map(textOf).join('');
let view: Renderer;
const render = async () => {
  await act(async () => { view = TestRenderer.create(<ProfileRecords titles={{} as PlayerTitlesState} user={{ id: 'viewer', isAnonymous: mockGuest, profile: mockProfile } as MobileAuthUser} />) as unknown as Renderer; });
};
beforeEach(() => {
  jest.clearAllMocks();
  mockGuest = false;
  mockHumanRecords = { profile: null, loading: false, error: null };
  mockProfile = { displayName: 'Player', username: 'player', sound: true, startPlayerAnimation: true, gamesPlayed: 4, gamesWon: 3, totalScore: 12.5 };
});
afterEach(async () => { await act(async () => view?.unmount()); });
it('shows the four cumulative counters and refreshes the existing profile on entry', async () => {
  await render();
  for (const [key, value] of [['gamesPlayed', '4'], ['wins', '3'], ['winRate', '75.0%'], ['totalScore', '12.5']]) {
    const card = view.root.findAllByProps({ testID: `profile-stat-${key}` })[0];
    expect(textOf(card)).toContain(value);
  }
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  expect(view.root.findAllByType(Text).map(textOf).join(' ')).toContain(t('settings.cumulativeExplanation'));
});
it('shows a finite zero win rate for a new account', async () => {
  mockProfile = { ...mockProfile!, gamesPlayed: 0, gamesWon: 0, totalScore: 0 };
  await render();
  expect(textOf(view.root.findAllByProps({ testID: 'profile-stat-winRate' })[0])).toContain('0.0%');
});
it('does not invent zero stats when the profile has not loaded', async () => {
  mockProfile = null;
  await render();
  expect(view.root.findAllByProps({ testID: 'profile-stat-gamesPlayed' })).toHaveLength(0);
  expect(view.root.findAllByType(Text).map(textOf).join(' ')).toContain(t('settings.cumulativeUnavailable'));
});
it('adds the records of matches between people, one section per mode', async () => {
  const record = { gamesPlayed: 8, gamesWon: 5, gamesLost: 3, winRate: 62.5 };
  mockHumanRecords.profile = {
    id: 'viewer', displayName: 'Player', avatarUrl: null,
    records: { normal: record, pro: { gamesPlayed: 0, gamesWon: 0, gamesLost: 0, winRate: 0 } },
  };
  await render();
  const text = view.root.findAllByType(Text).map(textOf);
  expect(text).toEqual(expect.arrayContaining(['8', '5', '3', '62.5%', '—']));
});
it('keeps the overall record when the records between people fail to load', async () => {
  mockHumanRecords.error = 'error';
  await render();
  expect(view.root.findAllByType(Text).map(textOf)).toContain(t('publicProfile.error'));
  expect(textOf(view.root.findAllByProps({ testID: 'profile-stat-wins' })[0])).toContain('3');
});
it('does not ask for records between people for a guest', async () => {
  mockGuest = true;
  mockHumanRecords.error = 'notFound';
  await render();
  expect(view.root.findAllByType(Text).map(textOf)).not.toContain(t('publicProfile.notFound'));
});

it.each([[false, true], [true, false]])('shows the titles when guest is %s: %s', async (guest, shown) => {
  mockGuest = guest;
  await render();
  expect(view.root.findAllByProps({ testID: 'titles-card' }).length > 0).toBe(shown);
});
