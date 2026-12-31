#!/usr/bin/env node
/**
 * Draws the title pictures for both themes, for the app (assets/images/titles) and the Web site
 * (public/titles). `-plain` is the same picture without its colours, for a title not earned yet.
 *
 * Usage, after `npm ci` here: node scripts/titles/build.mjs
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

import { picture, THEMES, TITLES } from './art.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const FOLDERS = ['mei-tra-mobile/assets/images/titles', 'mei-tra-frontend/public/titles'].map((path) => join(ROOT, path));

/** Shown up to 80 points wide, on screens of up to three pixels a point. */
const PIXELS = 240;

for (const folder of FOLDERS) mkdirSync(folder, { recursive: true });
for (const theme of THEMES) {
  for (const key of Object.keys(TITLES)) {
    const drawing = sharp(Buffer.from(picture(theme, key, PIXELS * 4))).resize(PIXELS);
    const plain = drawing.clone().modulate({ saturation: 0 });
    for (const folder of FOLDERS) {
      await drawing.clone().webp({ quality: 88 }).toFile(join(folder, `${key}-${theme}.webp`));
      await plain.clone().webp({ quality: 88 }).toFile(join(folder, `${key}-${theme}-plain.webp`));
    }
  }
}
