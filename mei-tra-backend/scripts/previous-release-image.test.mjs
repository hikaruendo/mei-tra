import test from 'node:test';
import assert from 'node:assert/strict';
import { choosePreviousImage } from './previous-release-image.mjs';

const release = (Version, Status, ImageRef) => ({ Version, Status, ImageRef });

test('picks the newest earlier image, skipping releases that reuse the current one', () => {
  const releases = [
    release(40, 'complete', 'registry.fly.io/mei-tra-backend:deployment-C'),
    release(39, 'complete', 'registry.fly.io/mei-tra-backend:deployment-C'),
    release(38, 'complete', 'registry.fly.io/mei-tra-backend:deployment-B'),
    release(37, 'complete', 'registry.fly.io/mei-tra-backend:deployment-A'),
  ];

  assert.equal(choosePreviousImage(releases), 'registry.fly.io/mei-tra-backend:deployment-B');
});

test('ignores failed releases and does not depend on the input order', () => {
  const releases = [
    release(37, 'complete', 'registry.fly.io/mei-tra-backend:deployment-A'),
    release(41, 'failed', 'registry.fly.io/mei-tra-backend:deployment-D'),
    release(40, 'complete', 'registry.fly.io/mei-tra-backend:deployment-C'),
    release(39, 'failed', 'registry.fly.io/mei-tra-backend:deployment-B'),
  ];

  assert.equal(choosePreviousImage(releases), 'registry.fly.io/mei-tra-backend:deployment-A');
});

test('accepts lower-case field names', () => {
  const releases = [
    { version: 2, status: 'complete', imageRef: 'image-2' },
    { version: 1, status: 'complete', imageRef: 'image-1' },
  ];

  assert.equal(choosePreviousImage(releases), 'image-1');
});

test('refuses to guess when no status is recognised', () => {
  const releases = [release(2, 'mystery', 'image-2'), release(1, 'mystery', 'image-1')];

  assert.throws(() => choosePreviousImage(releases), /Statuses seen: mystery/);
});

test('refuses when there is no earlier image', () => {
  const releases = [release(2, 'complete', 'image-1'), release(1, 'complete', 'image-1')];

  assert.throws(() => choosePreviousImage(releases), /Every successful release uses the current image/);
});

test('refuses an empty list', () => {
  assert.throws(() => choosePreviousImage([]), /no releases/);
});
