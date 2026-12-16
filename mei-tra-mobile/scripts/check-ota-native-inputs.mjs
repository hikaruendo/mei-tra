import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// 検査用コマンドと Jest の設定だけを除外し、install・prebuildなどのビルド用フックは比較する。
const verificationScripts = new Set(['lint', 'lint:ci', 'typecheck', 'test', 'check:architecture']);
export function requiresNativeBuild(path, readManifest) {
  if (path === 'package.json' || path === 'mei-tra-mobile/package.json') {
    try {
      const [before, after] = readManifest(path).map(value => {
        const parsed = JSON.parse(value);
        if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('invalid_manifest');
        // Jest の設定はテストのときだけ読まれ、アプリのバンドルにもネイティブにも入らない。
        const { scripts = {}, jest: _jest, ...runtime } = parsed;
        if (!scripts || Array.isArray(scripts) || typeof scripts !== 'object') throw new Error('invalid_scripts');
        return { ...runtime, scripts: Object.fromEntries(Object.entries(scripts).filter(([name]) => !verificationScripts.has(name))) };
      });
      return !isDeepStrictEqual(before, after);
    } catch {
      return true;
    }
  }
  return /^(package-lock\.json|mei-tra-mobile\/(app\.json|eas\.json|package-lock\.json|ios\/.*|android\/.*|plugins\/.*))$/.test(path);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [base, head] = process.argv.slice(2);
  if (!base || !head) throw new Error('base/headが必要です');
  const git = args => execFileSync('git', args, { encoding: 'utf8' });
  const files = git(['diff', '--name-only', base, head]).trim().split('\n').filter(Boolean);
  const read = path => [base, head].map(ref => git(['show', `${ref}:${path}`]));
  process.stdout.write(files.filter(path => requiresNativeBuild(path, read)).join('\n'));
}
