import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const root = new URL('../../', import.meta.url);
const documents = {};
for (const locale of ['ja', 'en']) {
  const messages = JSON.parse(
    await readFile(
      new URL(`mei-tra-frontend/messages/${locale}.json`, root),
      'utf8',
    ),
  );
  documents[locale] = messages.tutorial;
  if (!documents[locale]) throw new Error('Missing tutorial source');
}
const data = {
  schemaVersion: 1,
  hash: createHash('sha256').update(JSON.stringify(documents)).digest('hex'),
  documents,
};
const file = new URL(
  '../src/knowledge/support.generated.json',
  import.meta.url,
);
await mkdir(new URL('../src/knowledge/', import.meta.url), { recursive: true });
const output = JSON.stringify(data, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if ((await readFile(file, 'utf8')) !== output)
    throw new Error('Run npm run support:knowledge');
} else await writeFile(file, output);
