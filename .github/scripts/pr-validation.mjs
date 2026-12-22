import { execFileSync } from 'node:child_process';
import path from 'node:path';

const SURFACES = [
  {
    label: 'Web',
    pattern:
      /^mei-tra-frontend\/(app|components|contexts|hooks|i18n|lib|messages|styles|types)\/|^mei-tra-frontend\/middleware\.ts$|^(contracts|shared)\//,
  },
  { label: 'モバイル', pattern: /^mei-tra-mobile\/src\/|^(contracts|shared)\// },
  { label: 'backend', pattern: /^mei-tra-backend\/(src|supabase\/migrations)\/|^contracts\// },
];
const ALIASES = [
  { app: 'mei-tra-frontend/', prefix: '@/', root: 'mei-tra-frontend/' },
  { app: 'mei-tra-mobile/', prefix: '@/', root: 'mei-tra-mobile/src/' },
  { app: '', prefix: '@contracts/', root: 'contracts/' },
  { app: '', prefix: '@meitra/contracts/', root: 'contracts/' },
  { app: '', prefix: '@meitra/', root: 'shared/' },
];
const SOURCE = /\.(ts|tsx|scss|css|json|sql)$/;
const TEST = /(^|\/)(__tests__|__mocks__|playwright)\/|\.(test|spec|e2e-spec)\.tsx?$/;
const IMPORT = /(?:from\s+|import\s*\(\s*|require\(\s*|import\s+)['"]([^'"]+)['"]/g;
const UNVERIFIED = /未確認|未検証|確認していない|確かめていない/;
const NOT_RUN =
  /未実施|(開いて|見て|動かして|試して|確認できて)い(ない|ません)|単体テストのみ/;
const PLACEHOLDER = /^(?:[-–—―ー\s]*|なし|無し|n\/a|todo|tbd)$/i;
const APPROVED = /利用者(が|の)了承/;
const MAX_CALLERS = 5;

export const isProductSource = (file) => SOURCE.test(file) && !TEST.test(file);

export function changedSurfaces(files) {
  const sources = files.filter(isProductSource);
  return SURFACES.filter(({ pattern }) =>
    sources.some((file) => pattern.test(file)),
  ).map(({ label }) => label);
}

function resolveImport(importer, specifier) {
  if (specifier.startsWith('.')) {
    return path.posix.join(path.posix.dirname(importer), specifier);
  }
  const alias = ALIASES.find(
    ({ app, prefix }) => importer.startsWith(app) && specifier.startsWith(prefix),
  );
  return alias ? alias.root + specifier.slice(alias.prefix.length) : null;
}

const moduleName = (file) =>
  file
    .replace(/\.tsx?$/, '')
    .replace(/\.(ios|android|native|web)$/, '')
    .replace(/\/index$/, '');

/**
 * 変更したファイルを import しているのに、差分に入っていないファイルを返す。
 * import 元が MAX_CALLERS を超える共通部品は、変更したファイル自身を shared に返す。
 */
export function unchangedCallers(changedFiles, sources) {
  const changed = new Set(changedFiles);
  const importers = new Map(
    changedFiles
      .filter((file) => /\.(tsx?|scss)$/.test(file) && isProductSource(file))
      .map((file) => [moduleName(file), { file, callers: new Set() }]),
  );
  for (const [file, text] of Object.entries(sources)) {
    if (!isProductSource(file) || changed.has(file)) continue;
    for (const [, specifier] of text.matchAll(IMPORT)) {
      const target = resolveImport(file, specifier);
      if (target) importers.get(moduleName(target))?.callers.add(file);
    }
  }
  const callers = new Set();
  const shared = [];
  for (const entry of importers.values()) {
    if (entry.callers.size > MAX_CALLERS) shared.push(entry.file);
    else entry.callers.forEach((file) => callers.add(file));
  }
  return { callers: [...callers].sort(), shared: shared.sort() };
}

export function validationRows(body) {
  const section = body.split(/^## Validation\s*$/m)[1]?.split(/^## /m)[0] ?? '';
  return section
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .filter((line) => line.trim().startsWith('|'))
    .map((line) =>
      line
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => cell.trim()),
    )
    .filter(
      (cells) => !cells.every((cell) => /^:?-*:?$/.test(cell)) && cells[0] !== '対象',
    );
}

function rowProblem(name, row) {
  if (!row) return `「${name}」の行が無い`;
  const [, condition, result, test] = row;
  if ([condition, result, test].some((cell) => PLACEHOLDER.test(cell ?? ''))) {
    return `「${name}」の行に空の欄がある（条件・動かして見た結果・テストを全部書く）`;
  }
  const text = `${condition} ${result} ${test}`;
  if ((UNVERIFIED.test(text) || NOT_RUN.test(result)) && !APPROVED.test(text)) {
    return `「${name}」を動かして確かめていない`;
  }
  return null;
}

export function findProblems({ body, surfaces, callers, shared }) {
  const rows = validationRows(body);
  return [
    ...surfaces.map((label) =>
      rowProblem(
        label,
        rows.find(([target]) => target.split(/[、,，・/\s`（）()]+/).includes(label)),
      ),
    ),
    ...[...callers, ...shared].map((file) =>
      rowProblem(
        file,
        rows.find(([target]) => target.includes(file)),
      ),
    ),
  ].filter(Boolean);
}

export function inspectChange(cwd, base, head = 'HEAD') {
  const repo = execFileSync('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
  }).trim();
  const git = (...args) =>
    execFileSync('git', ['-C', repo, '-c', 'core.quotePath=false', ...args], {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    });
  const mergeBase = git('merge-base', base, head).trim();
  const list = (filter) =>
    git('diff', '--name-only', `--diff-filter=${filter}`, mergeBase, head)
      .split('\n')
      .filter(Boolean);
  const files = list('ACMRD');
  let matches = '';
  try {
    matches = git(
      'grep', '-HE', '--full-name', '--no-color',
      `(from|import|require).*['"][.@]`, head, '--',
      'mei-tra-frontend/*.ts', 'mei-tra-frontend/*.tsx',
      'mei-tra-mobile/src/*.ts', 'mei-tra-mobile/src/*.tsx',
    );
  } catch (error) {
    if (error.status !== 1) throw error;
  }
  const sources = {};
  for (const line of matches.split('\n')) {
    const match = line.slice(head.length + 1).match(/^(.+?\.tsx?):(.*)$/);
    if (match) sources[match[1]] = `${sources[match[1]] ?? ''}${match[2]}\n`;
  }
  return {
    surfaces: changedSurfaces(files),
    // 新しく足したファイルには、前からある呼び出し元が無い
    ...unchangedCallers(list('MR'), sources),
  };
}

export function report({ problems, surfaces, callers, shared }) {
  return [
    '変更を動かして確かめた記録が、PR 本文の Validation に足りない。',
    '',
    ...problems.map((problem) => `- ${problem}`),
    '',
    'PR 本文の「## Validation」に次の表を入れる。書く前に、実際に動かして結果を見る。',
    '',
    '| 対象 | 条件 | 動かして見た結果 | テスト |',
    '| :--- | :--- | :--- | :--- |',
    ...surfaces.map((label) => `| ${label} |  |  |  |`),
    ...[...callers, ...shared].map((file) => `| \`${file}\` |  |  |  |`),
    '',
    ...(callers.length > 0
      ? [
          `- ${callers.join('、')} は、変更したファイルを使っているのに変更していない。同じ条件（再戦中、再接続後、観戦など）で何が出るかを見る。`,
        ]
      : []),
    ...(shared.length > 0
      ? [
          `- ${shared.join('、')} は、${MAX_CALLERS} か所より多くから使われている。代表の画面を選び、「条件」の欄に書く。`,
        ]
      : []),
    '- 1 つの操作でまとめて確かめたときは、「対象」の欄に複数のパスを並べて 1 行にしてよい。',
    '- テストを足さないときは「テスト」の欄に理由を書く。',
    '- どうしても動かせないときは利用者に聞く。利用者が了承したときだけ「未確認（利用者が了承: 理由）」と書く。',
  ].join('\n');
}
