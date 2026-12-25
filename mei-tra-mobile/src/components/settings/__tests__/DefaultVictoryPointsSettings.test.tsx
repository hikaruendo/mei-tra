import React from 'react';
import { TextInput } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { DefaultVictoryPointsSettings } from '../DefaultVictoryPointsSettings';
import { t } from '@/i18n';
const mockStored = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockStored.get(key) ?? null,
  setItem: async (key: string, value: string) => { mockStored.set(key, value); },
}));
const mockUpdate = jest.fn(); const mockToken = jest.fn(); const mockRefresh = jest.fn();
const mockUser = { id: 'viewer', isAnonymous: false, profile: { defaultPointsToWin: 5 as number | undefined } };
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, getAccessToken: mockToken, refreshProfile: mockRefresh }) }));
jest.mock('@/lib/profile-api', () => ({ updateProfile: (...args: unknown[]) => mockUpdate(...args) }));
type Node = { props: { children?: unknown; onPress?: () => void; onChangeText: (value: string) => void; value: string } };
type Tree = { root: { findAllByType: (type: unknown) => Node[]; findAllByProps: (props: Record<string, unknown>) => Node[] }; unmount: () => void };
const input = (tree: Tree) => tree.root.findAllByType(TextInput)[0];
const save = (tree: Tree) => tree.root.findAllByProps({ accessibilityRole: 'button' }).find(n => n.props.onPress)?.props.onPress?.();
async function render() { let tree!: Tree; await act(async () => { tree = TestRenderer.create(<DefaultVictoryPointsSettings />) as unknown as Tree; }); return tree; }
beforeEach(() => { jest.resetAllMocks(); mockStored.clear(); mockToken.mockResolvedValue('token'); mockUser.isAnonymous = false; mockUser.profile.defaultPointsToWin = 5; mockUpdate.mockResolvedValue({ id: 'viewer', preferences: { defaultPointsToWin: 20 } }); mockRefresh.mockImplementation(async (profile) => { mockUser.profile.defaultPointsToWin = profile.preferences.defaultPointsToWin; }); });
it('変更した初期値だけを保存し、再表示で復元する', async () => {
  const tree = await render();
  act(() => input(tree).props.onChangeText('20'));
  await act(async () => save(tree));
  expect(mockUpdate).toHaveBeenCalledWith('viewer', 'token', { preferences: { defaultPointsToWin: 20 } });
  expect(mockRefresh).toHaveBeenCalledWith({ id: 'viewer', preferences: { defaultPointsToWin: 20 } });
  expect(input(tree).props.value).toBe('20');
  act(() => tree.unmount());
  const reopened = await render(); expect(input(reopened).props.value).toBe('20'); act(() => reopened.unmount());
});
it.each(['', '0', '1.5', '1000'])('不正値 %s はそのまま表示して保存しない', async value => {
  const tree = await render(); act(() => input(tree).props.onChangeText(value)); await act(async () => save(tree));
  expect(input(tree).props.value).toBe(value);
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(tree.root.findAllByProps({ children: t('settings.invalidVictoryPoints') }).length).toBeGreaterThan(0);
  act(() => tree.unmount());
});
it('ゲストは端末に保存し、登録した後も自分で変えるまで引き継ぐ', async () => {
  mockUser.isAnonymous = true;
  mockUser.profile.defaultPointsToWin = undefined;
  const tree = await render();
  expect(input(tree).props.value).toBe('17');
  act(() => input(tree).props.onChangeText('20'));
  await act(async () => save(tree));
  expect(mockUpdate).not.toHaveBeenCalled();
  act(() => tree.unmount());
  const reopened = await render(); expect(input(reopened).props.value).toBe('20'); act(() => reopened.unmount());
  mockUser.isAnonymous = false;
  const registered = await render(); expect(input(registered).props.value).toBe('20'); act(() => registered.unmount());
  mockUser.profile.defaultPointsToWin = 7;
  const changed = await render(); expect(input(changed).props.value).toBe('7'); act(() => changed.unmount());
});
it('保存失敗では入力を残し、再試行できる', async () => {
  mockUpdate.mockRejectedValueOnce(new Error('offline'));
  const tree = await render(); act(() => input(tree).props.onChangeText('20')); await act(async () => save(tree));
  expect(input(tree).props.value).toBe('20'); expect(mockRefresh).not.toHaveBeenCalled();
  await act(async () => save(tree)); expect(mockRefresh).toHaveBeenCalledTimes(1); act(() => tree.unmount());
});
