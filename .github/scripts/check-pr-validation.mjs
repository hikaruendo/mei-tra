// CI では PR の本文を、Claude Code のフックでは gh pr create に渡す本文を調べる。
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { findProblems, inspectChange, report } from './pr-validation.mjs';

function check(body, repo, base, head) {
  const change = inspectChange(repo, base, head);
  const problems = findProblems({ body, ...change });
  return problems.length > 0 ? report({ problems, ...change }) : null;
}

function deny(reason) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    }),
  );
}

function baseRef(repo, options) {
  const name = options.match(/\s(?:--base|-B)[=\s]+["']?([^\s"']+)/)?.[1] ?? 'main';
  const ref = `origin/${name}`;
  try {
    execFileSync('git', ['-C', repo, 'rev-parse', '--verify', '--quiet', ref]);
    return ref;
  } catch {
    return 'origin/main';
  }
}

function runHook() {
  const payload = JSON.parse(readFileSync(0, 'utf8'));
  const command = payload.tool_input?.command ?? '';
  const create = command.match(/(?:^|[;&|(\n])\s*gh\s+pr\s+create\b([\s\S]*)/);
  if (!create) return;
  const options = create[1].replace(/<<-?\s*['"]?(\w+)['"]?[\s\S]*?\n\s*\1\b/g, '');

  const repo = payload.cwd ?? process.cwd();
  const bodyFile = options.match(/\s(?:--body-file|-F)[=\s]+(?:"([^"]+)"|'([^']+)'|(\S+))/);
  const file = bodyFile?.[1] ?? bodyFile?.[2] ?? bodyFile?.[3];
  let body = create[1];
  if (file && file !== '-') {
    const resolved = path.resolve(repo, file);
    if (!existsSync(resolved)) {
      deny(`PR 本文のファイル ${file} を読めない。本文を先に別のコマンドで書き、絶対パスで渡す。`);
      return;
    }
    body = readFileSync(resolved, 'utf8');
  }
  const message = check(body, repo, baseRef(repo, options));
  if (message) deny(message);
}

if (process.argv.includes('--hook')) {
  runHook();
} else {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const message = check(
    event.pull_request.body ?? '',
    process.cwd(),
    event.pull_request.base.sha,
    event.pull_request.head.sha,
  );
  if (message) {
    console.error(message);
    process.exit(1);
  }
  console.log('動作確認の記録がそろっている。');
}
