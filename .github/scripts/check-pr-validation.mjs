// CI では PR の本文を、Claude Code のフックでは gh pr create に渡す本文を調べる。
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { findProblems, inspectChange, report } from './pr-validation.mjs';

function check(body, repo, base) {
  const change = inspectChange(repo, base);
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

function runHook() {
  const payload = JSON.parse(readFileSync(0, 'utf8'));
  const command = payload.tool_input?.command ?? '';
  if (!/(^|[;&|(\n])\s*gh\s+pr\s+create\b/.test(command)) return;

  const repo = payload.cwd ?? process.cwd();
  const bodyFile = command.match(/(?:--body-file|-F)[=\s]+(?:"([^"]+)"|'([^']+)'|(\S+))/);
  const file = bodyFile?.[1] ?? bodyFile?.[2] ?? bodyFile?.[3];
  let body = command;
  if (file && file !== '-') {
    const resolved = path.resolve(repo, file);
    if (!existsSync(resolved)) {
      deny(`PR 本文のファイル ${file} を読めない。本文を先に別のコマンドで書き、絶対パスで渡す。`);
      return;
    }
    body = readFileSync(resolved, 'utf8');
  }
  const message = check(body, repo, 'origin/main');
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
  );
  if (message) {
    console.error(message);
    process.exit(1);
  }
  console.log('動作確認の記録がそろっている。');
}
