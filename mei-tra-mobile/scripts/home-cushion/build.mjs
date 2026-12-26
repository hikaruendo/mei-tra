#!/usr/bin/env node
/**
 * Renders the home's cushion and the tassel that starts a game into assets/images.
 *
 * Both come from the table's own cushion scene in mei-tra-frontend/scripts/table-art,
 * turned to stand on a corner, so the cloth, the gold and the light match. The tassel
 * is a picture of its own because it moves. The constants printed at the end are the
 * ones src/components/menu/cushion-art.ts holds.
 *
 * Usage, after `npm ci` here and in mei-tra-frontend: node scripts/home-cushion/build.mjs
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../../..');
// Playwright and three are the frontend's, like the scene itself.
const { chromium } = createRequire(join(REPO, 'mei-tra-frontend/package.json'))('playwright');
const IMAGES = join(REPO, 'mei-tra-mobile/assets/images');
const RENDER_SIZE = 2048;
/** The cloth's width in the pictures: 350pt, the widest the home draws it, on a 3x screen. */
const CLOTH_PIXELS = 1050;
/** Cord above the tassel, in the scene's units; the cloth's half-width is about 1.2. */
const CORD = 1.2;
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript' };

const server = createServer(async (request, response) => {
  const file = join(REPO, normalize(new URL(request.url, 'http://x').pathname));
  try {
    const body = await readFile(file);
    response.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const browser = await chromium.launch();
const render = async (layer) => {
  const page = await browser.newPage({ viewport: { width: RENDER_SIZE, height: RENDER_SIZE } });
  page.on('pageerror', (error) => console.error(error));
  await page.goto(
    `http://127.0.0.1:${server.address().port}/mei-tra-mobile/scripts/home-cushion/render.html?size=${RENDER_SIZE}&layer=${layer}&cord=${CORD}`,
  );
  await page.waitForFunction(() => window.__framing, null, { timeout: 90_000 });
  const framing = await page.evaluate(() => window.__framing);
  const png = await page.locator('canvas').screenshot({ omitBackground: true });
  return { png, framing };
};
const [cushion, shadow, tassel] = await Promise.all(['cushion', 'shadow', 'tassel'].map(render));
await browser.close();
server.close();

const { clothLeft, clothRight, clothBottom, tasselBottom } = cushion.framing;
const cloth = clothRight - clothLeft;
const scale = CLOTH_PIXELS / cloth;

/** The box around everything drawn in the pictures, even around the middle. */
async function frameOf(...pictures) {
  const boxes = await Promise.all(pictures.map(async ({ png }) => {
    const { info } = await sharp(png).trim({ background: '#00000000', threshold: 2 }).toBuffer({ resolveWithObject: true });
    const top = -info.trimOffsetTop;
    const left = -info.trimOffsetLeft;
    return { top, bottom: top + info.height, left: Math.min(left, RENDER_SIZE - left - info.width) };
  }));
  const top = Math.min(...boxes.map((box) => box.top));
  const left = Math.min(...boxes.map((box) => box.left));
  return { top, left, width: RENDER_SIZE - 2 * left, height: Math.max(...boxes.map((box) => box.bottom)) - top };
}

const write = (name, { png }, frame, detail = 1) =>
  sharp(png)
    .extract(frame)
    .resize({ width: Math.round(frame.width * scale * detail) })
    .webp({ quality: 88, alphaQuality: 100, effort: 6 })
    .toFile(join(IMAGES, `${name}.webp`));

const frame = await frameOf(cushion, shadow);
const pull = await frameOf(tassel);
await Promise.all([
  write('home-cushion', cushion, frame),
  // Soft all over, so a small picture is enough.
  write('home-cushion-shadow', shadow, frame, 0.35),
  write('home-tassel', tassel, pull),
]);

const share = (pixels) => Number((pixels / cloth).toFixed(4));
console.log({
  CUSHION: { width: share(frame.width), height: share(frame.height), corner: share(clothBottom - frame.top) },
  TASSEL: {
    width: share(pull.width),
    height: share(pull.height),
    above: share(clothBottom - pull.top),
    below: share(tasselBottom - clothBottom),
  },
});
