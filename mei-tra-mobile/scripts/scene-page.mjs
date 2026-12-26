/**
 * Opens a three.js scene page of this repository in a headless browser, for the scripts
 * that render the home's pictures. Playwright and three are the frontend's.
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(join(REPO, 'mei-tra-frontend/package.json'))('playwright');
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript' };

export const IMAGES = join(REPO, 'mei-tra-mobile/assets/images');

/** `render(path, size)` gives the page's canvas as a PNG, and what it left in `window.__done`. */
export async function openScenes() {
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
  return {
    async render(path, { width, height }) {
      const page = await browser.newPage({ viewport: { width, height } });
      page.on('pageerror', (error) => console.error(error));
      await page.goto(`http://127.0.0.1:${server.address().port}/mei-tra-mobile/scripts/${path}`);
      await page.waitForFunction(() => window.__done, null, { timeout: 90_000 });
      const done = await page.evaluate(() => window.__done);
      const png = await page.locator('canvas').screenshot({ omitBackground: true });
      return { png, done };
    },
    async close() {
      await browser.close();
      server.close();
    },
  };
}
