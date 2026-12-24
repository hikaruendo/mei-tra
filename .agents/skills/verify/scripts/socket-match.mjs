#!/usr/bin/env node
// ゲスト 1 人と COM 3 席の対局を Socket だけで始め、届いたイベントを表示する。
// 使い方: node socket-match.mjs [--idle] [--seconds N] [--backend URL]
//   --idle  turn-ping に答えない。自分の手番から約 2 分で席が COM に代わる
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    idle: { type: 'boolean', default: false },
    seconds: { type: 'string' },
    backend: { type: 'string' },
  },
});
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const stack = path.join(repo, '.cache/verify/stack.json');
const backend = new URL(
  values.backend ?? (existsSync(stack) ? JSON.parse(readFileSync(stack, 'utf8')).backend.url : 'http://localhost:3355'),
).origin;
if (!['localhost', '127.0.0.1'].includes(new URL(backend).hostname)) throw new Error('ローカルの backend だけに使う。');

const { io } = createRequire(path.join(repo, 'mei-tra-backend/package.json'))('socket.io-client');
const env = readFileSync(path.join(repo, 'mei-tra-backend/.env.development'), 'utf8');
const anonKey = env.match(/^SUPABASE_ANON_KEY_DEV=["']?([^"'\s]+)/m)[1];
const signup = await fetch('http://127.0.0.1:54321/auth/v1/signup', {
  method: 'POST',
  headers: { apikey: anonKey, 'Content-Type': 'application/json' },
  body: JSON.stringify({ data: {} }),
});
if (!signup.ok) throw new Error(`ゲストを作れない: ${signup.status} ${await signup.text()}`);
const { access_token: token } = await signup.json();

const contract = readFileSync(path.join(repo, 'contracts/socket.ts'), 'utf8');
const protocolKey = contract.match(/GAME_PROTOCOL_AUTH_KEY = '([^']+)'/)[1];
const protocolVersion = Number(contract.match(/GAME_PROTOCOL_VERSION = (\d+)/)[1]);

const startedAt = Date.now();
const log = (...message) => console.log(`${((Date.now() - startedAt) / 1000).toFixed(1).padStart(6)}s`, ...message);
const socket = io(backend, { auth: { token, [protocolKey]: protocolVersion }, transports: ['websocket'], reconnection: false });
let roomId;
let started = false;
let backToLobby = false;
const errors = [];

socket.onAny((event, payload) => {
  if (event === 'update-users' || event === 'rooms-list') return;
  log('←', event, JSON.stringify(payload ?? null).slice(0, 160));
  if (event === 'turn-ping' && !values.idle) socket.emit('turn-ack', { roomId });
  if (event === 'error-message') errors.push(payload);
  if (event === 'back-to-lobby') backToLobby = true;
});
await new Promise((resolve, reject) => {
  socket.once('update-users', resolve);
  socket.once('connect_error', reject);
  socket.once('disconnect', (reason) => reject(new Error(`接続が切れた: ${reason}`)));
});

const send = (event, payload) => socket.timeout(10_000).emitWithAck(event, payload);
const created = await send('create-room', { name: 'verify', pointsToWin: 5, gameMode: 'normal' });
if (!created.success) throw new Error(`create-room: ${created.error}`);
roomId = created.room.id;
log('部屋', roomId);
const filled = await send('fill-with-com', { roomId });
if (!filled.success) throw new Error(`fill-with-com: ${JSON.stringify(errors)}`);
started = (await send('start-game', { roomId }))?.success !== false;

const seconds = Number(values.seconds ?? (values.idle ? 210 : 20));
const deadline = Date.now() + seconds * 1000;
while (Date.now() < deadline && socket.connected && !backToLobby) {
  await new Promise((resolve) => setTimeout(resolve, 200));
}
const removed = backToLobby;
const connected = socket.connected;
if (!removed && connected) await send('leave-room', { roomId }).catch(() => {});
socket.disconnect();

const replacedByCom = errors.some((error) => String(error).includes('unresponsive during their turn - converted to COM'));
const passed = started && (values.idle ? removed && replacedByCom : connected && errors.length === 0 && !removed);
log(passed ? '成功' : '失敗', JSON.stringify({ started, connected, removed, replacedByCom, errors }));
process.exit(passed ? 0 : 1);
