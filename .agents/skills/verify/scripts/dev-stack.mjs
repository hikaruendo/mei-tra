#!/usr/bin/env node
// 使い方: node dev-stack.mjs up [web] [mobile] | status | down
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const repo = git('rev-parse', '--show-toplevel');
const mainCheckout = git('worktree', 'list', '--porcelain').split('\n')[0].slice('worktree '.length);
const stateDir = path.join(repo, '.cache/verify');
const stateFile = path.join(stateDir, 'stack.json');
const readState = () => (existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {});
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function processStart(pid) {
  try {
    return execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

// Mac を再起動すると、記録した pid を別のプログラムが使うことがあるので、プロセスの開始時刻も比べる。
const isAlive = ({ pid, startedAt }) => Boolean(startedAt) && processStart(pid) === startedAt;

function canListen(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', (error) => resolve(error.code === 'EAFNOSUPPORT'));
    server.listen({ port, host }, () => server.close(() => resolve(true)));
  });
}

async function freePort(start) {
  for (let port = start; port < start + 50; port += 1) {
    if ((await canListen(port, '0.0.0.0')) && (await canListen(port, '::'))) return port;
  }
  return fail(`${start} から 50 個のポートが全部使われている。`);
}

function install(directory) {
  const cwd = path.join(repo, directory);
  const lock = createHash('sha256').update(readFileSync(path.join(cwd, 'package-lock.json'))).digest('hex');
  const stamp = path.join(stateDir, `lock-${directory.replaceAll('/', '_')}`);
  const current = existsSync(path.join(cwd, 'node_modules')) && existsSync(stamp) && readFileSync(stamp, 'utf8') === lock;
  if (current) return Promise.resolve();
  console.log(`npm ci: ${directory}`);
  return new Promise((resolve, reject) => {
    spawn('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd, stdio: 'inherit' })
      .once('error', reject)
      .once('exit', (code) => {
        if (code !== 0) return reject(new Error(`npm ci が失敗した: ${directory}`));
        writeFileSync(stamp, lock);
        return resolve();
      });
  });
}

function requireLocal(label, url) {
  if (!url || !LOCAL_HOSTS.includes(new URL(url).hostname)) {
    fail(`${label} がローカルを指していない。本番につながるので起動しない。`);
  }
}

function readEnv(file, key) {
  if (!existsSync(file)) return undefined;
  return readFileSync(file, 'utf8').match(new RegExp(`^${key}=["']?([^"'\\s]+)`, 'm'))?.[1];
}

// backend の ConfigModule と同じ順（環境変数、.env.local、.env.development、.env）で読む。
function checkBackendEnv() {
  const files = ['.env.local', '.env.development', '.env'].map((file) => path.join(repo, 'mei-tra-backend', file));
  const url = process.env.SUPABASE_URL_DEV ?? files.map((file) => readEnv(file, 'SUPABASE_URL_DEV')).find(Boolean);
  requireLocal('backend の SUPABASE_URL_DEV', url);
}

function envFile(app, supabaseKey) {
  const target = path.join(repo, app, '.env.local');
  const source = path.join(mainCheckout, app, '.env.local');
  if (!existsSync(target)) {
    if (!existsSync(source)) fail(`${source} が無い。ローカルの Supabase を指す .env.local を先に用意する。`);
    copyFileSync(source, target);
  }
  requireLocal(`${target} の ${supabaseKey}`, readEnv(target, supabaseKey));
  return target;
}

function start(name, cwd, command, args, env, url) {
  const log = path.join(stateDir, `${name}.log`);
  const output = openSync(log, 'w');
  const child = spawn(command, args, {
    cwd: path.join(repo, cwd),
    env: { ...process.env, ...env },
    detached: true,
    stdio: ['ignore', output, output],
  });
  child.unref();
  const state = { ...readState(), [name]: { pid: child.pid, startedAt: processStart(child.pid), url, log } };
  writeFileSync(stateFile, JSON.stringify(state, null, 2));
}

async function waitFor(name, seconds = 120) {
  const entry = readState()[name];
  const { url, log } = entry;
  for (let i = 0; i < seconds; i += 1) {
    if (!isAlive(entry)) fail(`${name} が起動中に終了した。ログ: ${log}`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (response.ok) return console.log(`${name}: ${url}  (ログ: ${log})`);
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return fail(`${name} が ${seconds} 回の確認で応答しない。ログ: ${log}`);
}

async function up(targets) {
  if (repo === mainCheckout) fail('main のチェックアウトでは使わない。npm ci と .env.local の書き換えが、動いているサーバーを壊す。worktree で実行する。');
  const running = Object.entries(readState()).filter(([, entry]) => isAlive(entry));
  if (running.length > 0) fail(`起動済み: ${running.map(([name]) => name).join('、')}。変えるときは先に down する。`);
  mkdirSync(stateDir, { recursive: true });
  rmSync(stateFile, { force: true });

  const supabase = await fetch('http://127.0.0.1:54321/auth/v1/health').catch(() => null);
  if (!supabase) fail('ローカルの Supabase が動いていない。mei-tra-backend で npm run supabase:start を実行する。');

  checkBackendEnv();
  const web = targets.includes('web');
  const mobile = targets.includes('mobile');
  if (web) envFile('mei-tra-frontend', 'NEXT_PUBLIC_SUPABASE_URL');
  const mobileEnv = mobile && envFile('mei-tra-mobile', 'EXPO_PUBLIC_SUPABASE_URL');
  await Promise.all([
    install('mei-tra-backend'),
    web && install('mei-tra-frontend'),
    mobile && install('.'),
  ]);

  const backendPort = await freePort(3355);
  const backend = `http://localhost:${backendPort}`;
  start('backend', 'mei-tra-backend', 'npm', ['run', 'start:dev'],
    { PORT: String(backendPort), NODE_ENV: 'development' }, `${backend}/api/health`);
  if (web) {
    const port = await freePort(3105);
    start('web', 'mei-tra-frontend', 'npm', ['run', 'dev', '--', '-p', String(port)],
      { NEXT_PUBLIC_SOCKET_URL: backend, NEXT_PUBLIC_BACKEND_URL: backend }, `http://localhost:${port}/ja`);
  }
  if (mobile) {
    const env = readFileSync(mobileEnv, 'utf8').replace(/^EXPO_PUBLIC_BACKEND_URL=.*\n?/m, '');
    writeFileSync(mobileEnv, `${env.trimEnd()}\nEXPO_PUBLIC_BACKEND_URL=${backend}\n`);
    const port = await freePort(8082);
    start('mobile', 'mei-tra-mobile', 'npx', ['expo', 'start', '--port', String(port), '--clear'],
      {}, `http://localhost:${port}`);
  }
  await Promise.all(Object.keys(readState()).map((name) => waitFor(name)));
}

function down() {
  for (const [name, entry] of Object.entries(readState())) {
    if (isAlive(entry)) {
      process.kill(-entry.pid, 'SIGTERM');
      console.log(`停止: ${name}`);
    } else {
      console.log(`既に終了: ${name}`);
    }
  }
  rmSync(stateFile, { force: true });
}

function status() {
  for (const [name, entry] of Object.entries(readState())) {
    console.log(`${name}: ${isAlive(entry) ? '起動中' : '終了'}  ${entry.url}  (ログ: ${entry.log})`);
  }
}

const [command, ...targets] = process.argv.slice(2);
const unknown = targets.filter((target) => !['web', 'mobile'].includes(target));
if (command === 'up' && unknown.length === 0) await up(targets);
else if (command === 'down') down();
else if (command === 'status') status();
else fail('使い方: dev-stack.mjs up [web] [mobile] | status | down');
