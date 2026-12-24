import React from 'react';
import { Image, StyleSheet, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { setLocale } from '@/i18n';
import { BrandHeader } from '../BrandHeader';

jest.mock('../../../../assets/images/meitra-header-dark.png', () => 'ja-logo');
jest.mock('../../../../assets/images/meitra-header-en-dark.png', () => 'en-logo');

jest.mock('../../../../assets/images/meitra-hero-dark.png', () => 'ja-hero');
jest.mock('../../../../assets/images/meitra-hero-en-dark.png', () => 'en-hero');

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
  expect(images[0].props).toMatchObject({
    accessible: true,
    accessibilityLabel: locale === 'ja' ? '明トラ Online' : 'Meitra Online',
    resizeMode: 'contain',
    source: `${locale}-logo`,
  });
  const labels = tree.root.findAllByType(Text).map(node => node.props.children);
  expect(labels).toEqual(['Player']);
  act(() => tree.unmount());
});

it.each(['ja', 'en'] as const)('ホームでは専用のロゴを使い、書いてある名前で読み上げる (%s)', locale => {
  setLocale(locale);
  let tree!: Tree;
  act(() => { tree = TestRenderer.create(<BrandHeader size="hero" />) as unknown as Tree; });
  expect(tree.root.findAllByType(Image)[0].props).toMatchObject({
    accessibilityLabel: locale === 'ja' ? '明専トランプ' : 'Meitra',
    source: `${locale}-hero`,
  });
  // The asset's own height would cover the notices above the home's logo.
  expect(StyleSheet.flatten(tree.root.findAllByType(Image)[0].props.style as object)).toMatchObject({ height: 'auto' });
  act(() => tree.unmount());
});
