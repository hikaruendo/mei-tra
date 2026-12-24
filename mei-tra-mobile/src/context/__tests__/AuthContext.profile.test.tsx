import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { TextInput } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
import type { UserProfileDto } from '@meitra/contracts/profile';
import type { AppLifecycleSnapshot } from '@/lib/app-lifecycle';
import { AuthProvider, useAuth } from '../AuthContext';
import { DefaultVictoryPointsSettings } from '@/components/settings/DefaultVictoryPointsSettings';

const mockFetch = jest.fn();
const mockUpdate = jest.fn();
const mockGetSession = jest.fn();
const mockGetUser = jest.fn();
let mockAuthChange: (event: string, session: Session | null) => void;
let mockLifecycle: (snapshot: AppLifecycleSnapshot, previous: AppLifecycleSnapshot) => void;

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: jest.fn() }));
jest.mock('expo-auth-session', () => ({ makeRedirectUri: jest.fn() }));
jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn() }));
jest.mock('@/lib/supabase', () => ({
  supabase: { auth: {
    getSession: () => mockGetSession(),
    getUser: () => mockGetUser(),
    onAuthStateChange: (callback: typeof mockAuthChange) => {
      mockAuthChange = callback;
      return { data: { subscription: { unsubscribe: jest.fn() } } };
    },
  } },
  clearLocalAuthSession: jest.fn(),
}));
jest.mock('@/lib/auth-session', () => ({
  createLatestAccessTokenGetter: () => async () => 'token',
  completeOAuthCallback: jest.fn(),
}));
jest.mock('@/lib/profile-api', () => ({
  fetchPlayerProfile: (...args: unknown[]) => mockFetch(...args),
  fetchPlayerProfileWithRetry: (...args: unknown[]) => mockFetch(...args),
  updateProfile: (...args: unknown[]) => mockUpdate(...args),
}));
jest.mock('@/lib/app-lifecycle', () => ({
  subscribeAppLifecycle: (listener: typeof mockLifecycle) => {
    mockLifecycle = listener;
    return jest.fn();
  },
}));
jest.mock('@/lib/notifications', () => ({ clearLocalNotificationRegistration: jest.fn(), unregisterPushToken: jest.fn() }));
jest.mock('@/lib/room-storage', () => ({ roomStorage: {} }));
jest.mock('@/lib/session-cleanup', () => ({ cleanupAfterAccountDeletion: jest.fn(), cleanupBeforeLocalSignOut: jest.fn() }));
jest.mock('@/lib/account-api', () => ({ deleteAccountRequest: jest.fn() }));
jest.mock('@/lib/apple-sign-in', () => ({ signInWithAppleIdToken: jest.fn() }));

const authUser = (id: string) => ({ id, email: `${id}@example.test`, is_anonymous: false }) as User;
const session = (id: string) => ({ user: authUser(id), access_token: `${id}-token` }) as Session;
const profile = (id: string, points: number): UserProfileDto => ({
  id, username: id, displayName: id, createdAt: '', updatedAt: '', lastSeenAt: '',
  gamesPlayed: 0, gamesWon: 0, totalScore: 0,
  preferences: { defaultPointsToWin: points, notifications: false, sound: true, theme: 'dark', fontSize: 'standard' },
});

let auth: ReturnType<typeof useAuth>;
type ProfileTree = {
  root: {
    findByType: (type: typeof TextInput) => { props: { onChangeText: (value: string) => void; value: string } };
    findByProps: (props: Record<string, unknown>) => { props: { onPress: () => Promise<void> } };
  };
  unmount: () => void;
};
function Probe() { auth = useAuth(); return <DefaultVictoryPointsSettings />; }
async function render() {
  let tree!: ProfileTree;
  await act(async () => { tree = TestRenderer.create(<AuthProvider><Probe /></AuthProvider>) as unknown as ProfileTree; });
  return tree;
}
beforeEach(() => {
  jest.clearAllMocks();
  mockGetSession.mockResolvedValue({ data: { session: session('viewer') }, error: null });
  mockGetUser.mockResolvedValue({ data: { user: authUser('viewer') } });
  mockFetch.mockResolvedValue(profile('viewer', 17));
  mockUpdate.mockResolvedValue(profile('viewer', 20));
});

it('保存レスポンスを反映し、保存後のGETが利用できなくても旧値へ戻らない', async () => {
  const tree = await render();
  mockFetch.mockRejectedValue(new Error('offline'));
  act(() => tree.root.findByType(TextInput).props.onChangeText('20'));
  await act(async () => { await tree.root.findByProps({ accessibilityRole: 'button' }).props.onPress(); });
  expect(mockUpdate).toHaveBeenCalledWith('viewer', 'token', { preferences: { defaultPointsToWin: 20 } });
  expect(auth.user?.profile?.defaultPointsToWin).toBe(20);
  expect(tree.root.findByType(TextInput).props.value).toBe('20');
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expect(mockGetUser).not.toHaveBeenCalled();
  act(() => tree.unmount());
});

it('保存前に始まったプロフィール取得が遅れて届いても保存値を上書きしない', async () => {
  const tree = await render();
  let resolve!: (value: UserProfileDto) => void;
  mockFetch.mockImplementationOnce(() => new Promise<UserProfileDto>((done) => { resolve = done; }));
  let loading!: Promise<void>;
  await act(async () => { loading = auth.refreshProfile(); });
  await act(async () => { await auth.refreshProfile(profile('viewer', 20)); });
  await act(async () => { resolve(profile('viewer', 17)); await loading; });
  expect(auth.user?.profile?.defaultPointsToWin).toBe(20);
  act(() => tree.unmount());
});

it('別アカウントへ切り替えた後に届いた保存レスポンスは反映しない', async () => {
  const tree = await render();
  const refreshBeforeSwitch = auth.refreshProfile;
  let resolve!: (value: UserProfileDto) => void;
  mockFetch.mockImplementationOnce(() => new Promise<UserProfileDto>((done) => { resolve = done; }));
  await act(async () => { mockAuthChange('SIGNED_IN', session('next-viewer')); });
  await act(async () => { await refreshBeforeSwitch(profile('viewer', 20)); });
  await act(async () => { resolve(profile('next-viewer', 25)); });
  expect(auth.user?.id).toBe('next-viewer');
  expect(auth.user?.profile?.defaultPointsToWin).toBe(25);
  act(() => tree.unmount());
});

it('起動時とアカウント切り替え時は、そのセッションのトークンで本人のプロフィールを読む', async () => {
  const tree = await render();
  expect(mockFetch).toHaveBeenLastCalledWith('viewer', 'viewer-token');
  await act(async () => { mockAuthChange('SIGNED_IN', session('next-viewer')); });
  expect(mockFetch).toHaveBeenLastCalledWith('next-viewer', 'next-viewer-token');
  act(() => tree.unmount());
});

it('アプリに戻ったときは、取り直したトークンで未取得のプロフィールを読む', async () => {
  mockFetch.mockRejectedValueOnce(new Error('offline'));
  const tree = await render();
  expect(auth.user?.profile).toBeNull();
  await act(async () => {
    mockLifecycle({ appState: 'active', isOnline: true }, { appState: 'background', isOnline: true });
  });
  expect(mockFetch).toHaveBeenLastCalledWith('viewer', 'token');
  expect(auth.user?.profile?.defaultPointsToWin).toBe(17);
  act(() => tree.unmount());
});
