import assert from 'node:assert/strict';
import test from 'node:test';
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
const caller = '| `room/[roomId].tsx` | 再戦中 | 今の対局だけが出た | room.test.tsx |';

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
    findProblems({ body: body('| Web、`room/[roomId].tsx` | 再戦中 | 出た | a.test.tsx |'), ...change }),
    [],
  );
});

test('rejects a missing row, an empty cell and prose outside the table', () => {
  assert.equal(findProblems({ body: body(web), ...change }).length, 1);
  assert.equal(findProblems({ body: body(web, '| `room/[roomId].tsx` | 再戦中 |  | a |'), ...change }).length, 1);
  assert.equal(findProblems({ body: `## Validation\nWeb と room/[roomId].tsx を見た`, ...change }).length, 2);
});

test('rejects an unverified row unless the user agreed', () => {
  const row = (result) => `| Web | 再戦中 | ${result} | a.test.tsx |`;
  assert.equal(findProblems({ body: body(row('未確認'), caller), ...change }).length, 1);
  assert.deepEqual(
    findProblems({ body: body(row('未確認（利用者が了承: 実機が無い）'), caller), ...change }),
    [],
  );
});
