import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../../', import.meta.url);
for (const locale of ['ja', 'en']) {
  const source = JSON.parse(
    await readFile(new URL(`./${locale}.json`, import.meta.url), 'utf8'),
  );
  for (const dir of ['mei-tra-frontend/messages', 'mei-tra-mobile/src/i18n']) {
    const path = new URL(`${dir}/${locale}.json`, root);
    const data = JSON.parse(await readFile(path, 'utf8'));
    const next = {
      ...data,
      support: source,
      privacy: {
        ...data.privacy,
        updated: source.privacyUpdated,
        section7: {
          title: source.privacyTitle,
          ...Object.fromEntries(
            source.privacyParagraphs.map((p, i) => [`p${i + 1}`, p]),
          ),
        },
      },
    };
    const text = JSON.stringify(next, null, 2) + '\n';
    if (process.argv.includes('--check')) {
      if (text !== (await readFile(path, 'utf8')))
        throw new Error(
          `Run node shared/support-content/sync.mjs (${dir}/${locale})`,
        );
    } else await writeFile(path, text);
  }
}
