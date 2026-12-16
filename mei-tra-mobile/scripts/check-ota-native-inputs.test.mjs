import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requiresNativeBuild } from './check-ota-native-inputs.mjs';
const manifest = { dependencies: { expo: '~54.0.0' }, version: '0.1.2' };
const read = (before, after) => () => [JSON.stringify(before), JSON.stringify(after)];
test('検査コマンドだけの差分をOTA可能として扱う', () => {
  for (const path of ['package.json', 'mei-tra-mobile/package.json']) {
    assert.equal(requiresNativeBuild(path, read({ ...manifest, scripts: { lint: 'eslint' } }, { ...manifest, scripts: { lint: 'sync && eslint' } })), false);
  }
});
test('Jest の設定だけの差分をOTA可能として扱う', () => {
  const before = { ...manifest, jest: { setupFilesAfterEnv: ['a.js'] } };
  const after = { ...manifest, jest: { setupFilesAfterEnv: ['a.js', 'b.js'] } };
  assert.equal(requiresNativeBuild('mei-tra-mobile/package.json', read(before, after)), false);
});
test('依存関係・バージョン・その他の設定変更を拒否する', () => {
  for (const after of [{ ...manifest, dependencies: { expo: '~55.0.0' } }, { ...manifest, version: '0.1.3' }, { ...manifest, main: 'other' }]) {
    assert.equal(requiresNativeBuild('mei-tra-mobile/package.json', read(manifest, after)), true);
  }
});
test('読取失敗・不正JSONを安全側で拒否する', () => {
  for (const readManifest of [() => { throw new Error('missing'); }, () => ['{}', '{'], () => ['{}', 'null']]) {
    assert.equal(requiresNativeBuild('mei-tra-mobile/package.json', readManifest), true);
  }
});
test('ネイティブ設定・ロックファイルを拒否し、画面のソースを区別する', () => {
  for (const path of ['package-lock.json', 'mei-tra-mobile/package-lock.json', 'mei-tra-mobile/app.json', 'mei-tra-mobile/eas.json', 'mei-tra-mobile/ios/A.swift', 'mei-tra-mobile/android/A.kt', 'mei-tra-mobile/plugins/a.js']) assert.equal(requiresNativeBuild(path), true);
  assert.equal(requiresNativeBuild('mei-tra-mobile/src/app/rooms.tsx'), false);
});

test('install・prebuild・EASのビルド用フックの変更を拒否する', () => {
  for (const name of ['postinstall', 'preinstall', 'prebuild', 'eas-build-post-install', 'build']) {
    assert.equal(requiresNativeBuild('mei-tra-mobile/package.json', read(manifest, { ...manifest, scripts: { [name]: 'patch-native' } })), true);
  }
});
