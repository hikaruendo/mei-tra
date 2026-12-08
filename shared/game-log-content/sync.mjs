import { readFile, writeFile } from "node:fs/promises";
const root = new URL("../../", import.meta.url);
for (const locale of ["ja", "en"]) {
  const source = JSON.parse(
    await readFile(new URL(`./${locale}.json`, import.meta.url), "utf8"),
  );
  for (const dir of ["mei-tra-frontend/messages", "mei-tra-mobile/src/i18n"]) {
    const path = new URL(`${dir}/${locale}.json`, root);
    const original = await readFile(path, "utf8");
    const data = JSON.parse(original);
    const section = dir.includes("frontend") ? "profile" : "settings";
    data[section].gameLogLearning = source.title;
    data[section].gameLogLearningHint = source.hint;
    data.gameArchive = {
      notice: source.notice,
      settings: source.settings,
      dismiss: source.dismiss,
    };
    data.privacy.section8 = {
      title: source.privacyTitle,
      ...Object.fromEntries(
        source.privacyParagraphs.map((p, i) => [`p${i + 1}`, p]),
      ),
    };
    const text = JSON.stringify(data, null, 2) + "\n";
    if (process.argv.includes("--check")) {
      if (text !== original)
        throw new Error(
          `Run node shared/game-log-content/sync.mjs (${dir}/${locale})`,
        );
    } else await writeFile(path, text);
  }
}
