import React from 'react';
import { Image, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { setLocale } from '@/i18n';
import { BrandHeader } from '../BrandHeader';

type Tree = {
  root: { findAllByType: (type: unknown) => { props: Record<string, unknown> }[] };
  unmount: () => void;
};

it.each(['ja', 'en'] as const)('ロゴのアプリ名と副題を重複なく表示する (%s)', locale => {
  setLocale(locale);
  let tree!: Tree;
  act(() => {
    tree = TestRenderer.create(<BrandHeader subtitle="Player" />) as unknown as Tree;
  });
  const images = tree.root.findAllByType(Image);
  expect(images).toHaveLength(1);
  expect(images[0].props).toMatchObject(locale === 'ja'
    ? { accessible: true, accessibilityLabel: '明トラ Online', resizeMode: 'contain' }
    : { accessible: false });
  const labels = tree.root.findAllByType(Text).map(node => node.props.children);
  expect(labels).toEqual(locale === 'ja' ? ['Player'] : ['Meitra Online', 'Player']);
  act(() => tree.unmount());
});
