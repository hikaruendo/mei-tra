import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
const script = new URL('./prepare-match-cutover.mjs', import.meta.url);
const uuid = '00000000-0000-4000-8000-000000000001';
const build = value => spawnSync(process.execPath, [script.pathname], { env: { ...process.env, ABANDONED_ROOM_IDS: value }, encoding: 'utf8' });
test('承認したUUIDとSQLのドル引用を保ち、書換前に検証する', () => {
  const result = build(JSON.stringify([uuid]));
  assert.equal(result.status, 0);
  assert.match(result.stdout, /do \$\$begin/);
  assert.doesNotMatch(result.stdout, /do \$begin/);
  assert.ok(result.stdout.indexOf('human_seats_exist') < result.stdout.indexOf("update public.rooms set status='finished'"));
  assert.ok(result.stdout.indexOf('playing_rooms_differ_from_approved_set') < result.stdout.indexOf("update public.rooms set status='finished'"));
});
test('未承認・重複・UUID以外の入力を拒否する', () => {
  for (const value of ['[]', 'null', '["invalid"]', JSON.stringify([uuid, uuid])]) assert.notEqual(build(value).status, 0);
});
