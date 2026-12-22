import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  changedSurfaces,
  findProblems,
  unchangedCallers,
} from './pr-validation.mjs';

const body = (...rows) =>
  ['## Validation', '| 対象 | 条件 | 動かして見た結果 | テスト |', '| :--- | :--- | :--- | :--- |', ...rows, '', '## Next'].join('\n');
const change = {
  surfaces: ['Web'],
  callers: ['mei-tra-mobile/src/app/room/[roomId].tsx'],
  shared: [],
};
const web = '| Web | 再戦中 | 今の対局だけが出た | GameDock.test.tsx |';
const caller = '| `mei-tra-mobile/src/app/room/[roomId].tsx` | 再戦中 | 今の対局だけが出た | room.test.tsx |';

test('ignores docs, tests and CI changes', () => {
  assert.deepEqual(
    changedSurfaces([
      'docs/a.md',
      'mei-tra-frontend/__tests__/components/A.test.tsx',
      'mei-tra-backend/src/a.spec.ts',
      '.github/workflows/a.yml',
    ]),
    [],
  );
});

test('finds each changed app, and both clients for shared code', () => {
  assert.deepEqual(changedSurfaces(['shared/a.ts']), ['Web', 'モバイル']);
  assert.deepEqual(changedSurfaces(['contracts/a.ts']), ['Web', 'モバイル', 'backend']);
  assert.deepEqual(changedSurfaces(['mei-tra-frontend/middleware.ts']), ['Web']);
  assert.deepEqual(changedSurfaces(['mei-tra-frontend/types/a.ts']), ['Web']);
  assert.deepEqual(changedSurfaces(['mei-tra-backend/supabase/migrations/a.sql']), ['backend']);
});

test('lists unchanged files that import changed code', () => {
  const sources = {
    'mei-tra-frontend/components/game/GameDock.tsx': "import { A } from '@/components/game/A';",
    'mei-tra-mobile/src/app/room/[roomId].tsx': 'import { useH } from "@/hooks/useH";',
    'mei-tra-frontend/components/game/B.tsx': "import A from './A';",
    'mei-tra-frontend/components/game/Other.tsx': "import A from '@/components/other/A';",
    'mei-tra-frontend/__tests__/A.test.tsx': "import A from '@/components/game/A';",
  };
  assert.deepEqual(
    unchangedCallers(
      ['mei-tra-frontend/components/game/A/index.tsx', 'mei-tra-mobile/src/hooks/useH.ts', 'mei-tra-frontend/components/game/B.tsx'],
      sources,
    ),
    {
      callers: ['mei-tra-frontend/components/game/GameDock.tsx', 'mei-tra-mobile/src/app/room/[roomId].tsx'],
      shared: [],
    },
  );
});

test('asks once for code that many files use', () => {
  const sources = Object.fromEntries(
    Array.from({ length: 6 }, (_, i) => [`mei-tra-frontend/components/C${i}.tsx`, "import { t } from '@/lib/t';"]),
  );
  assert.deepEqual(unchangedCallers(['mei-tra-frontend/lib/t.ts'], sources), {
    callers: [],
    shared: ['mei-tra-frontend/lib/t.ts'],
  });
});

test('accepts a complete record, including one row for several paths', () => {
  assert.deepEqual(findProblems({ body: body(web, caller), ...change }), []);
  assert.deepEqual(
    findProblems({ body: body('| Web、`mei-tra-mobile/src/app/room/[roomId].tsx` | 再戦中 | 出た | a.test.tsx |'), ...change }),
    [],
  );
});

test('rejects a missing row, an empty cell and prose outside the table', () => {
  assert.equal(findProblems({ body: body(web), ...change }).length, 1);
  assert.equal(findProblems({ body: body(web, '| `mei-tra-mobile/src/app/room/[roomId].tsx` | 再戦中 |  | a |'), ...change }).length, 1);
  assert.equal(findProblems({ body: `## Validation\nWeb と mei-tra-mobile/src/app/room/[roomId].tsx を見た`, ...change }).length, 2);
});

test('rejects an unverified row unless the user agreed', () => {
  const row = (result) => `| Web | 再戦中 | ${result} | a.test.tsx |`;
  assert.equal(findProblems({ body: body(row('未確認'), caller), ...change }).length, 1);
  assert.deepEqual(
    findProblems({ body: body(row('未確認（利用者が了承: 実機が無い）'), caller), ...change }),
    [],
  );
});

test('finds callers of shared code, contracts, platform files and stylesheets', () => {
  const caller = 'mei-tra-mobile/src/components/B.tsx';
  for (const [changed, specifier] of [
    ['shared/game-client/hand-order.ts', '@meitra/game-client/hand-order'],
    ['contracts/game.ts', '@meitra/contracts/game'],
    ['contracts/room.ts', '@contracts/room'],
    ['mei-tra-mobile/src/lib/confirm-action.native.ts', '@/lib/confirm-action'],
    ['mei-tra-mobile/src/components/B.module.scss', './B.module.scss'],
  ]) {
    assert.deepEqual(
      unchangedCallers([changed], { [caller]: `import { a } from '${specifier}';` }).callers,
      [caller],
      changed,
    );
  }
});

test('counts one row for two apps, but not a Web row for a mobile file', () => {
  const row = (target) => `| ${target} | 再戦中 | 出た | a.test.tsx |`;
  const both = { surfaces: ['Web', 'モバイル'], callers: [], shared: [] };
  assert.deepEqual(findProblems({ body: body(row('モバイル、Web')), ...both }), []);
  assert.equal(findProblems({ body: body(row('Webhook')), ...both }).length, 2);

  const files = ['mei-tra-frontend/components/game/P.tsx', 'mei-tra-mobile/src/components/game/P.tsx'];
  const problems = findProblems({ body: body(row(files[0])), surfaces: [], callers: files, shared: [] });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /mei-tra-mobile/);
});

test('rejects placeholders and other ways to say it was not run', () => {
  for (const cells of ['- | - | -', '未確認 | 出た | a', '再戦中 | 画面は開いていない | a', '再戦中 | 出た | なし']) {
    const problems = findProblems({ body: body(`| Web | ${cells} |`), surfaces: ['Web'], callers: [], shared: [] });
    assert.equal(problems.length, 1, cells);
  }
});

test('the hook and CI read the right body, base and head', () => {
  const repo = mkdtempSync(path.join(tmpdir(), 'pr-validation-'));
  const script = fileURLToPath(new URL('./check-pr-validation.mjs', import.meta.url));
  const git = (...args) =>
    execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
      encoding: 'utf8',
    }).trim();
  const write = (file, text) => {
    mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    writeFileSync(path.join(repo, file), text);
  };
  const save = () => {
    git('add', '-A');
    git('commit', '-qm', 'x');
    return git('rev-parse', 'HEAD');
  };
  const hook = (command, cwd = repo) => {
    const run = spawnSync('node', [script, '--hook'], {
      input: JSON.stringify({ cwd, tool_input: { command } }),
      encoding: 'utf8',
    });
    assert.equal(run.status, 0, run.stderr);
    return run.stdout;
  };
  const ci = (file, base, head) => {
    const pull_request = { body: readFileSync(path.join(repo, file), 'utf8'), base: { sha: base }, head: { sha: head } };
    write('event.json', JSON.stringify({ pull_request }));
    const env = { ...process.env, GITHUB_EVENT_PATH: path.join(repo, 'event.json') };
    return spawnSync('node', [script], { cwd: repo, env }).status;
  };
  try {
    git('init', '-q');
    write('mei-tra-mobile/src/hooks/useH.ts', 'export const useH = 1;\n');
    write('mei-tra-mobile/src/app/room/[roomId].tsx', "import { useH } from '@/hooks/useH';\n");
    const base = save();
    git('update-ref', 'refs/remotes/origin/main', base);
    write('mei-tra-mobile/src/hooks/useH.ts', 'export const useH = 2;\n');
    const head = save();
    git('update-ref', 'refs/remotes/origin/feature', head);

    write('msg.txt', 'message');
    write('ok.md', body('| モバイル | 再戦中 | 出た | a |', caller));
    write('ng.md', body('| モバイル | 再戦中 | 出た | a |'));
    assert.match(hook('gh pr create --body-file ../ng.md', path.join(repo, 'mei-tra-mobile')), /room\/\[roomId\]\.tsx/);
    assert.equal(hook('gh pr create --body-file ../ok.md', path.join(repo, 'mei-tra-mobile')), '');
    assert.equal(hook('git commit -F msg.txt && gh pr create --body-file ok.md'), '');
    assert.equal(hook(`gh pr create --body "$(cat <<'EOF'\n${readFileSync(path.join(repo, 'ok.md'), 'utf8')}\nEOF\n)"`), '');
    assert.equal(hook('grep "gh pr create" a'), '');
    assert.equal(ci('ng.md', base, head), 1);
    assert.equal(ci('ok.md', base, head), 0);

    write('README.md', 'x');
    write('docs.md', '## Validation\n');
    const child = save();
    assert.equal(hook('gh pr create --base feature --body-file docs.md'), '');
    assert.match(hook('gh pr create --body-file docs.md'), /deny/);

    write('mei-tra-frontend/lib/other.ts', 'export {};\n');
    save();
    assert.equal(ci('docs.md', head, child), 0);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
