#!/usr/bin/env node
// Cut original pixels out of the ace of spades; never redraw or recolour them.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const sourcePath = 'shared/game-client/assets/densho/A_S.jpg';
const manifestPath = resolve(root, 'shared/brand/manifest.json');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const source = await readFile(resolve(root, sourcePath));
const names = {
  ja: await readFile(new URL('./meitra-ink.png', import.meta.url)),
  en: await readFile(new URL('./meitra-en-ink.png', import.meta.url)),
};
const onlineInk = await readFile(new URL('./online-ink.png', import.meta.url));
const onlineBoldInk = await readFile(new URL('./online-bold-ink.png', import.meta.url));
const lettering = hash(Buffer.concat([...Object.values(names), onlineInk, onlineBoldInk]));
const recipe = await readFile(fileURLToPath(import.meta.url));
const crop = { left: 348, top: 524, width: 456, height: 534 };
const header = { width: 1080, height: 244, transparent: true };
// The home screen's logo: the name over a heavy "ONLINE".
const stacked = { width: 532, height: 296, transparent: true };
// The "A" over its small spade, printed in the corner of the scanned ace.
const cornerIndex = { left: 214, top: 244, width: 96, height: 266 };
// The framed ace alone, at twice the header's size and cut to its edge.
const cardEdge = { left: 64, top: 16, width: 352, height: 456 };
const outputs = [
  { path: 'shared/brand/meitra-spade.png', width: crop.width, height: crop.height, transparent: true, asset: 'master' },
  { path: 'mei-tra-mobile/assets/images/meitra-icon.png', width: 1024, height: 1024, ink: 800, transparent: false },
  // The whole drawing fits within the central 66/108 safe circle, including wing tips.
  { path: 'mei-tra-mobile/assets/images/meitra-adaptive-foreground.png', width: 1024, height: 1024, ink: 600, transparent: true },
  { path: 'mei-tra-mobile/assets/images/meitra-splash.png', width: 1024, height: 1024, ink: 800, transparent: true },
  { path: 'mei-tra-mobile/assets/images/meitra-card.png', width: cardEdge.width, height: cardEdge.height, transparent: true, asset: 'card' },
  { path: 'mei-tra-mobile/assets/images/meitra-ace.png', width: cardEdge.width, height: cardEdge.height, transparent: true, asset: 'ace' },
  ...Object.keys(names).flatMap(locale => {
    const prefix = locale === 'ja' ? 'meitra-header' : `meitra-header-${locale}`;
    return [
      { path: `mei-tra-mobile/assets/images/${prefix}-dark.png`, ...header, asset: `${locale}-dark` },
      { path: `mei-tra-mobile/assets/images/${prefix}-stacked-dark.png`, ...stacked, asset: `${locale}-stacked-dark` },
      { path: `mei-tra-frontend/public/brand/${prefix}-dark.png`, ...header, asset: `${locale}-dark` },
      { path: `mei-tra-frontend/public/brand/${prefix}-light.png`, ...header, asset: `${locale}-light` },
    ];
  }),
  { path: 'mei-tra-frontend/public/brand/meitra-spade.png', width: 192, height: 192, ink: 158, transparent: false },
  { path: 'mei-tra-frontend/app/icon.png', width: 512, height: 512, ink: 400, transparent: false },
  { path: 'mei-tra-frontend/app/apple-icon.png', width: 180, height: 180, ink: 140, transparent: false },
];
const icoPath = 'mei-tra-frontend/app/favicon.ico';

if (process.argv.includes('--check')) {
  // Hash committed renders rather than relying on platform-specific PNG encoders.
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest.source !== hash(source) || manifest.lettering !== lettering || manifest.recipe !== hash(recipe)) {
    throw new Error('Brand source/recipe changed; run npm run assets:brand.');
  }
  const expected = [...outputs.map(({ path }) => path), icoPath].sort();
  if (JSON.stringify(Object.keys(manifest.outputs).sort()) !== JSON.stringify(expected)) {
    throw new Error('Brand asset manifest does not cover all outputs.');
  }
  for (const path of expected) {
    const bytes = await readFile(resolve(root, path));
    if (hash(bytes) !== manifest.outputs[path]) throw new Error(`Stale brand asset: ${path}`);
    const spec = outputs.find(output => output.path === path);
    if (spec && (bytes.readUInt32BE(16) !== spec.width || bytes.readUInt32BE(20) !== spec.height ||
      bytes[25] !== (spec.transparent ? 6 : 2))) {
      throw new Error(`Unexpected PNG size/alpha: ${path}`);
    }
  }
  const app = JSON.parse(await readFile(resolve(root, 'mei-tra-mobile/app.json'), 'utf8')).expo;
  const splash = app.plugins.find(plugin => Array.isArray(plugin) && plugin[0] === 'expo-splash-screen')?.[1];
  if (app.icon !== './assets/images/meitra-icon.png' || app.ios.icon !== app.icon || app.web.favicon !== app.icon ||
    app.android.adaptiveIcon.foregroundImage !== './assets/images/meitra-adaptive-foreground.png' ||
    app.android.adaptiveIcon.backgroundColor !== '#ffffff' ||
    splash?.image !== './assets/images/meitra-splash.png' || splash?.backgroundColor !== '#ffffff') {
    throw new Error('App icon/splash config differs from the shared white brand assets.');
  }
  console.log(`${expected.length} brand assets and native icon/splash configuration verified.`);
} else {
  let sharp;
  for (const workspace of ['mei-tra-frontend', 'mei-tra-mobile']) {
    try { sharp = createRequire(resolve(root, workspace, 'package.json'))('sharp'); break; } catch { /* Try the other installed client. */ }
  }
  if (!sharp) throw new Error('Install Web or mobile dependencies to generate brand assets.');
  const { data } = await sharp(source).extract(crop).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const rgba = Buffer.alloc(crop.width * crop.height * 4);
  for (let i = 0; i < crop.width * crop.height; i++) {
    const [r, g, b] = data.subarray(i * 3, i * 3 + 3);
    // The source has cool grey lettering behind the silhouette. Keep its dark
    // ink and warm gold; remove only white/cool background pixels in this crop.
    const foreground = Math.max(r, g, b) < 135 || (r - b > 25 && g - b > 12 && r > g);
    rgba.set([r, g, b, foreground ? 255 : 0], i * 4);
  }
  const master = await sharp(rgba, { raw: { width: crop.width, height: crop.height, channels: 4 } }).png().toBuffer();
  const square = async (size, ink, transparent) => {
    const mark = await sharp(master).resize({ width: ink, height: ink, fit: 'inside', kernel: 'lanczos3' }).toBuffer();
    let result = sharp({ create: { width: size, height: size, channels: 4, background: { r: 255, g: 255, b: 255, alpha: transparent ? 0 : 1 } } })
      .composite([{ input: mark, gravity: 'centre' }]);
    if (!transparent) result = result.removeAlpha();
    return result.png().toBuffer();
  };
  const frame = (scale) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${240 * scale}" height="${header.height * scale}" viewBox="0 0 120 122">
    <rect x="16" y="4" width="88" height="114" rx="8" fill="#fff"/>
    <rect x="20" y="8" width="80" height="106" rx="5" fill="none" stroke="#bb903d" stroke-width="2"/>
    <path fill="#bb903d" d="M26 22L30 15L34 22L30 29ZM86 100L90 93L94 100L90 107Z"/>
  </svg>`);
  const plainFrame = Buffer.from(frame(2).toString().replace(/<path[^>]*>/, ''));
  const framed = async (scale) => {
    const spade = await sharp(master).resize({ width: 144 * scale, height: 168 * scale, fit: 'inside' }).png().toBuffer();
    return sharp(frame(scale)).composite([{ input: spade }]).png().toBuffer();
  };
  const framedCard = await framed(1);
  // The same card with the ace's own index in two corners instead of the diamonds.
  const indexedAce = async () => {
    const mark = await sharp(source).extract(cornerIndex).greyscale().raw().toBuffer();
    // The grey lettering beside the small spade is lighter than any of the ink.
    const alpha = Buffer.from(mark.map((value) => Math.max(0, Math.min(255, (150 - value) * 2.4))));
    const index = await sharp(await sharp({ create: { width: cornerIndex.width, height: cornerIndex.height, channels: 3, background: '#231f20' } })
      .joinChannel(alpha, { raw: { width: cornerIndex.width, height: cornerIndex.height, channels: 1 } }).png().toBuffer())
      .resize({ width: 46 }).png().toBuffer();
    const spade = await sharp(master).resize({ width: 226 }).png().toBuffer();
    return sharp(plainFrame).composite([
      { input: spade },
      { input: index, left: 90, top: 46 },
      { input: await sharp(index).rotate(180).toBuffer(), left: 480 - 90 - 46, top: 488 - 46 - 127 },
    ]).png().toBuffer();
  };
  // 墨の濃淡をアルファ値として使い、配色だけをテーマごとに切り替える。
  const ink = async (mask, background) => {
    const { width, height } = await sharp(mask).metadata();
    return sharp({ create: { width, height, channels: 3, background } })
      .joinChannel(mask).png().toBuffer();
  };
  const wordmark = async (name, main, accent) =>
    sharp({ create: { width: header.width, height: header.height, channels: 4, background: 'transparent' } })
      .composite([
        { input: framedCard, left: 0, top: 0 },
        { input: await ink(name, main), left: 248, top: 34 },
        { input: await ink(onlineInk, accent), left: 762, top: 70 },
      ]).png().toBuffer();
  const stackedMark = async (name, main, accent) => {
    const layer = (input) => sharp({ create: { width: stacked.width, height: stacked.height, channels: 4, background: 'transparent' } })
      .composite(input).png().toBuffer();
    const text = await layer([
      { input: await ink(name, main), left: 16, top: 8 },
      { input: await ink(onlineBoldInk, accent), left: 26, top: 190 },
    ]);
    // A dark edge lifts the letters off the woven cloth.
    const edge = await sharp(text).extractChannel('alpha').blur(5).linear(10, -60).toColourspace('b-w').png().toBuffer();
    return layer([{ input: await ink(edge, '#1c0c08') }, { input: text }]);
  };
  const assets = { master, card: await sharp(await framed(2)).extract(cardEdge).png().toBuffer() };
  assets.ace = await sharp(await indexedAce()).extract(cardEdge).png().toBuffer();
  for (const [locale, name] of Object.entries(names)) {
    assets[`${locale}-dark`] = await wordmark(name, '#f7f1de', '#dfc58b');
    assets[`${locale}-stacked-dark`] = await stackedMark(name, '#f7f1de', '#dfc58b');
    assets[`${locale}-light`] = await wordmark(name, '#172c21', '#73572f');
  }
  const manifest = { source: hash(source), lettering, recipe: hash(recipe), outputs: {} };
  const save = async (path, bytes) => {
    await mkdir(dirname(resolve(root, path)), { recursive: true });
    await writeFile(resolve(root, path), bytes);
    manifest.outputs[path] = hash(bytes);
  };
  for (const spec of outputs) {
    const bytes = spec.ink ? await square(spec.width, spec.ink, spec.transparent) : assets[spec.asset];
    await save(spec.path, bytes);
  }
  // ICO directory with lossless PNG entries, for 16/32/48 px browser tabs.
  const sizes = [16, 32, 48];
  const pngs = await Promise.all(sizes.map(size => square(size, Math.round(size * 0.88), false)));
  const directory = Buffer.alloc(6 + sizes.length * 16);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(sizes.length, 4);
  let offset = directory.length;
  pngs.forEach((png, i) => {
    const entry = 6 + i * 16;
    directory[entry] = sizes[i]; directory[entry + 1] = sizes[i];
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(png.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  await save(icoPath, Buffer.concat([directory, ...pngs]));
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`${outputs.length + 1} brand assets generated from the original ace.`);
}
