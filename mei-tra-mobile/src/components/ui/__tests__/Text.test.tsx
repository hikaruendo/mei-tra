import React, { createRef } from 'react';
import { Text as NativeText, TextInput as NativeInput, type TextInputInstance, type TextStyle } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { Text, TextInput } from '../Text';
import { MiniCard } from '@/components/game/MiniCard';
import { FontSizeContext } from '@/context/FontSizeContext';
import { flattenStyle } from '@/test-utils/flatten-style';

type Node = { props: { style?: TextStyle; children?: React.ReactNode; allowFontScaling?: boolean; onChangeText?: (value: string) => void } };
type Tree = { root: { findAllByType: (type: unknown) => Node[] }; unmount: () => void };

it('文字・行高・入力欄を拡大し、入れ子の継承サイズは二重に拡大しない', () => {
  let tree!: Tree;
  act(() => { tree = TestRenderer.create(
    <FontSizeContext.Provider value="xlarge">
      <Text style={{ fontSize: 20, lineHeight: 30 }}>本文<Text>強調</Text><Text style={{ fontSize: 10 }}>注記</Text></Text>
      <TextInput style={{ fontSize: 16, lineHeight: 24 }} />
    </FontSizeContext.Provider>,
  ) as unknown as Tree; });
  const texts = tree.root.findAllByType(NativeText);
  expect(flattenStyle(texts[0].props.style)).toMatchObject({ fontSize: 27, lineHeight: 40.5 });
  expect(flattenStyle(texts[1].props.style)).not.toHaveProperty('fontSize');
  expect(flattenStyle(texts[2].props.style)).toMatchObject({ fontSize: 13.5 });
  const input = flattenStyle(tree.root.findAllByType(NativeInput)[0].props.style);
  expect(input.fontSize).toBeCloseTo(21.6);
  expect(input.lineHeight).toBeCloseTo(32.4);
  act(() => tree.unmount());
});

it('標準ではサイズと読み上げ・入力イベント・refを保持する', () => {
  let tree!: Tree;
  const ref = createRef<TextInputInstance>();
  const onChangeText = jest.fn();
  act(() => { tree = TestRenderer.create(<><Text style={{ fontSize: 16 }}>本文</Text><TextInput ref={ref} onChangeText={onChangeText} /></>) as unknown as Tree; });
  const text = tree.root.findAllByType(NativeText)[0];
  expect(flattenStyle(text.props.style)).toMatchObject({ fontSize: 16 });
  expect(text.props.allowFontScaling).not.toBe(false);
  tree.root.findAllByType(NativeInput)[0].props.onChangeText?.('入力');
  expect(onChangeText).toHaveBeenCalledWith('入力');
  expect(ref.current).not.toBeNull();
  act(() => tree.unmount());
});

it('カード内のランク・スーツは特大でも固定寸法で表示する', () => {
  let tree!: Tree & { update: (element: React.ReactElement) => void };
  act(() => { tree = TestRenderer.create(<MiniCard card="5♠" />) as unknown as typeof tree; });
  const sizes = () => tree.root.findAllByType(NativeText).map(node => flattenStyle(node.props.style)?.fontSize);
  const standard = sizes();
  act(() => tree.update(<FontSizeContext.Provider value="xlarge"><MiniCard card="5♠" /></FontSizeContext.Provider>));
  expect(sizes()).toEqual(standard);
  act(() => tree.unmount());
});
