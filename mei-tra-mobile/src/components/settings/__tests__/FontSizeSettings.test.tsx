import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { t } from '@/i18n';
import { FontSizeContext } from '@/context/FontSizeContext';
import { FontSizeSettings } from '../FontSizeSettings';

const mockUpdate = jest.fn();
const mockRefresh = jest.fn();
const mockToken = jest.fn();
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({
  user: { id: 'viewer' }, getAccessToken: mockToken, refreshProfile: mockRefresh,
}) }));
jest.mock('@/lib/profile-api', () => ({ updateProfile: (...args: unknown[]) => mockUpdate(...args) }));

type Node = { props: { accessibilityRole?: string; accessibilityLabel?: string; accessibilityState?: { checked: boolean }; onPress: () => void } };
type Tree = { root: { findAll: (predicate: (node: Node) => boolean) => Node[] }; update: (value: React.ReactElement) => void; unmount: () => void };
const option = (tree: Tree, preset: string) => tree.root.findAll(n => n.props.accessibilityRole === 'radio' && n.props.accessibilityLabel === t(`settings.fontSize_${preset}`))[0];
const render = async () => {
  let tree!: Tree;
  await act(async () => { tree = TestRenderer.create(<FontSizeSettings />) as unknown as Tree; });
  return tree;
};
beforeEach(() => { jest.resetAllMocks(); mockToken.mockResolvedValue('token'); mockUpdate.mockResolvedValue({}); mockRefresh.mockResolvedValue(undefined); });

it('選択中の項目は保存せず、変更した設定だけを保存する', async () => {
  const tree = await render();
  await act(async () => option(tree, 'standard').props.onPress());
  expect(mockUpdate).not.toHaveBeenCalled();
  await act(async () => option(tree, 'xlarge').props.onPress());
  expect(mockUpdate).toHaveBeenCalledWith('viewer', 'token', { preferences: { fontSize: 'xlarge' } });
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  await act(async () => tree.update(<FontSizeContext.Provider value="xlarge"><FontSizeSettings /></FontSizeContext.Provider>));
  expect(option(tree, 'xlarge').props.accessibilityState?.checked).toBe(true);
  await act(async () => tree.unmount());
});
it('連打中の保存は1回だけ送信する', async () => {
  let resolve!: () => void;
  mockUpdate.mockReturnValue(new Promise<void>(done => { resolve = done; }));
  const tree = await render();
  await act(async () => { const press = option(tree, 'xlarge').props.onPress; press(); press(); });
  expect(mockUpdate).toHaveBeenCalledTimes(1);
  await act(async () => resolve());
  await act(async () => tree.unmount());
});
it.each(['save', 'token'])('%sエラーでは選択を変更せず再試行できる', async failure => {
  if (failure === 'save') mockUpdate.mockRejectedValueOnce(new Error('Save failed'));
  else mockToken.mockResolvedValueOnce(null);
  const tree = await render();
  await act(async () => option(tree, 'xlarge').props.onPress());
  expect(mockRefresh).not.toHaveBeenCalled();
  expect(option(tree, 'standard').props.accessibilityState?.checked).toBe(true);
  expect(tree.root.findAll(n => n.props.accessibilityRole === 'alert').length).toBeGreaterThan(0);
  await act(async () => option(tree, 'xlarge').props.onPress());
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
});
