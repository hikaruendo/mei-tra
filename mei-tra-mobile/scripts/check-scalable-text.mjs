import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
// カード内の文字は固定のカード寸法に収める。UI文字は共通の拡大処理を通す。
const nativeTextOwners = new Set(['components/ui/Text.tsx', 'components/game/MiniCard.tsx', 'components/game/CardArtwork.tsx']);

export function findUnscaledTextImports(source, fileName = 'source.tsx') {
  const ast = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines = [];
  const namespaces = new Set();
  for (const statement of ast.statements) {
    if (!ts.isImportDeclaration(statement) || statement.moduleSpecifier.text !== 'react-native' || statement.importClause?.isTypeOnly) continue;
    const bindings = statement.importClause?.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        if (!element.isTypeOnly && ['Text', 'TextInput'].includes((element.propertyName ?? element.name).text)) {
          lines.push(ast.getLineAndCharacterOfPosition(element.getStart()).line + 1);
        }
      }
    }
  }
  const visit = (node) => {
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && namespaces.has(node.expression.text) && ['Text', 'TextInput'].includes(node.name.text)) {
      lines.push(ast.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return lines;
}

async function scan(directory) {
  const violations = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') violations.push(...await scan(path));
    } else if (/\.tsx?$/.test(entry.name) && !nativeTextOwners.has(relative(join(projectRoot, 'src'), path))) {
      const source = await readFile(path, 'utf8');
      violations.push(...findUnscaledTextImports(source, path).map(line => `${relative(projectRoot, path)}:${line}`));
    }
  }
  return violations;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const violations = await scan(join(projectRoot, 'src'));
  if (violations.length) {
    console.error('文字と入力欄は @/components/ui/Text から取り込んでください。\n' + violations.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('UI文字の拡大経路を確認しました。');
  }
}
