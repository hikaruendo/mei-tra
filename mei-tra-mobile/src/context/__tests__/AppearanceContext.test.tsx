import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { Appearance, StyleSheet } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { ThemeSettings } from '@/components/settings/ThemeSettings';
import { Screen } from '@/components/ui/Screen';
import { AppearanceProvider } from '@/context/AppearanceContext';
import { themes } from '@/theme/themed';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn().mockResolvedValue(undefined),
}));
const getItem = jest.mocked(AsyncStorage.getItem);
const setItem = jest.mocked(AsyncStorage.setItem);

interface Node { props: Record<string, unknown> & { onPress: () => void } }
interface Tree {
  root: {
    findAllByProps: (props: object) => Node[];
    findByType: (type: unknown) => { findAll: (match: (node: Node) => boolean) => Node[] };
  };
  toJSON: () => unknown;
  unmount: () => void;
}

let tree: Tree;
const open = async () => {
  await act(async () => {
    tree = TestRenderer.create(
      <AppearanceProvider><Screen><ThemeSettings /></Screen></AppearanceProvider>,
    ) as unknown as Tree;
  });
};
const option = (name: string) => tree.root.findAllByProps({ testID: `theme-${name}` })[0];
const checked = (name: string) =>
  tree.root.findAllByProps({ testID: `theme-${name}`, accessibilityRole: 'radio' })
    .some(({ props }) => (props.accessibilityState as { checked: boolean }).checked);
const ground = () =>
  tree.root.findByType(Screen)
    .findAll(({ props }) => Boolean(props.style) && typeof props.style !== 'function')
    .map(({ props }) => StyleSheet.flatten(props.style as object) as { backgroundColor?: string })
    .find(({ backgroundColor }) => backgroundColor)?.backgroundColor;

let setColorScheme: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  getItem.mockResolvedValue(null);
  setColorScheme = jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
});
afterEach(() => {
  act(() => tree.unmount());
  setColorScheme.mockRestore();
});

it('一度も選んでいない人は、端末の設定に関係なくダークで始まる', async () => {
  await open();
  expect(checked('dark')).toBe(true);
  expect(ground()).toBe(themes.dark.colors.background);
  expect(setColorScheme).toHaveBeenLastCalledWith('dark');
});

it('ライトを選ぶと、開いている画面がその場で変わり、選択を端末に残す', async () => {
  await open();
  act(() => option('light').props.onPress());
  expect(checked('light')).toBe(true);
  expect(checked('dark')).toBe(false);
  expect(ground()).toBe(themes.light.colors.background);
  expect(setItem).toHaveBeenCalledWith('meitra.theme', 'light');
  expect(setColorScheme).toHaveBeenLastCalledWith('light');
});

it('次の起動では、選んだライトで始まる', async () => {
  getItem.mockResolvedValue('light');
  await open();
  expect(checked('light')).toBe(true);
  expect(ground()).toBe(themes.light.colors.background);
});

it('読み込みが終わるまで、別のテーマを一瞬でも描かない', async () => {
  let finish!: (value: string) => void;
  getItem.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  await open();
  expect(tree.toJSON()).toBeNull();
  await act(async () => finish('light'));
  expect(ground()).toBe(themes.light.colors.background);
});

it('読めない値や失敗では、ダークで起動する', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  getItem.mockRejectedValue(new Error('unavailable'));
  await open();
  expect(checked('dark')).toBe(true);
  warn.mockRestore();
});
