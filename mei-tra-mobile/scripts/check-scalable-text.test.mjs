import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findUnscaledTextImports } from './check-scalable-text.mjs';

test('直接・別名・名前空間経由のUI文字を検出する', () => {
  assert.equal(findUnscaledTextImports("import { Text, TextInput as Input } from 'react-native';").length, 2);
  assert.equal(findUnscaledTextImports("import * as RN from 'react-native'; const node = <RN.Text />;").length, 1);
});
test('共通部品と型のみの参照は許可する', () => {
  assert.deepEqual(findUnscaledTextImports("import { Text } from '@/components/ui/Text'; import type { TextInput } from 'react-native';"), []);
  assert.deepEqual(findUnscaledTextImports("import { type TextInput, View } from 'react-native';"), []);
});
