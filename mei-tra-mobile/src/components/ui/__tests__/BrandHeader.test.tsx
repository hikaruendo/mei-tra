import React from 'react';
import { Image, StyleSheet, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { setLocale } from '@/i18n';
import { ThemeContext, themes } from '@/theme/themed';
import { BrandHeader } from '../BrandHeader';

jest.mock('../../../../assets/images/meitra-card.png', () => 'card');
jest.mock('../../../../assets/images/meitra-hero-dark.png', () => 'ja-logo');
jest.mock('../../../../assets/images/meitra-hero-en-dark.png', () => 'en-logo');
jest.mock('../../../../assets/images/meitra-hero-light.png', () => 'ja-logo-light');
jest.mock('../../../../assets/images/meitra-hero-en-light.png', () => 'en-logo-light');

type Tree = {
  root: { findAllByType: (type: unknown) => { props: Record<string, unknown> }[] };
  unmount: () => void;
};

it.each(['ja', 'en'] as const)('左の札と右の文字でロゴを作り、読み上げは文字だけにする (%s)', locale => {
  setLocale(locale);
  let tree!: Tree;
  act(() => {
    tree = TestRenderer.create(<BrandHeader subtitle="Player" />) as unknown as Tree;
  });
  const images = tree.root.findAllByType(Image);
  expect(images).toHaveLength(2);
  expect(images[0].props).toMatchObject({ accessible: false, source: 'card' });
  expect(images[1].props).toMatchObject({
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
  expect(tree.root.findAllByType(Image)[1].props).toMatchObject({
    accessibilityLabel: locale === 'ja' ? '明専トランプ' : 'Meitra',
    source: `${locale}-logo`,
  });
  // The asset's own height would cover the notices above the home's logo.
  expect(StyleSheet.flatten(tree.root.findAllByType(Image)[1].props.style as object)).toMatchObject({ height: 'auto' });
  act(() => tree.unmount());
});

it.each(['ja', 'en'] as const)('ライトでは暗い文字にし、座布団の上だけ明るい文字のままにする (%s)', locale => {
  setLocale(locale);
  let tree!: Tree;
  act(() => {
    tree = TestRenderer.create(
      <ThemeContext.Provider value={themes.light}>
        <BrandHeader />
        <BrandHeader size="hero" />
      </ThemeContext.Provider>,
    ) as unknown as Tree;
  });
  const sources = tree.root.findAllByType(Image).map(node => node.props.source);
  expect(sources).toEqual(['card', `${locale}-logo-light`, 'card', `${locale}-logo`]);
  act(() => tree.unmount());
});
