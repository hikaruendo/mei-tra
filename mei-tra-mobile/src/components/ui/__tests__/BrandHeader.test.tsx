import React from 'react';
import { Image, StyleSheet, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { setLocale } from '@/i18n';
import { BrandHeader } from '../BrandHeader';

jest.mock('../../../../assets/images/meitra-card.png', () => 'card');
jest.mock('../../../../assets/images/meitra-hero-dark.png', () => 'ja-logo');
jest.mock('../../../../assets/images/meitra-hero-en-dark.png', () => 'en-logo');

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
    accessibilityLabel: locale === 'ja' ? '明専トランプ' : 'Meitra',
    resizeMode: 'contain',
    source: `${locale}-logo`,
  });
  const labels = tree.root.findAllByType(Text).map(node => node.props.children);
  expect(labels).toEqual(['Player']);
  act(() => tree.unmount());
});

it.each(['ja', 'en'] as const)('ホームでも同じロゴを使い、幅いっぱいに広げる (%s)', locale => {
  setLocale(locale);
  let tree!: Tree;
  act(() => { tree = TestRenderer.create(<BrandHeader size="hero" />) as unknown as Tree; });
  expect(tree.root.findAllByType(Image)[0].props).toMatchObject({
    accessibilityLabel: locale === 'ja' ? '明専トランプ' : 'Meitra',
    source: `${locale}-logo`,
  });
  // The asset's own height would cover the notices above the home's logo.
  expect(StyleSheet.flatten(tree.root.findAllByType(Image)[0].props.style as object)).toMatchObject({ height: 'auto' });
  act(() => tree.unmount());
});

it('カード付きでは、ロゴの左にカードを置き、読み上げはロゴだけにする', () => {
  setLocale('ja');
  let tree!: Tree;
  act(() => { tree = TestRenderer.create(<BrandHeader withCard />) as unknown as Tree; });
  const images = tree.root.findAllByType(Image).map(node => node.props);
  expect(images.map(props => props.source)).toEqual(['card', 'ja-logo']);
  expect(images.map(props => props.accessible)).toEqual([false, true]);
  act(() => tree.unmount());
});
