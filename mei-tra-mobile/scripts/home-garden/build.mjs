#!/usr/bin/env node
/**
 * Renders the garden behind the home into assets/images, by night for the dark theme and
 * by day for the light one.
 *
 * Usage, after `npm ci` here and in mei-tra-frontend: node scripts/home-garden/build.mjs
 */
import { join } from 'node:path';

import sharp from 'sharp';

import { IMAGES, openScenes } from '../scene-page.mjs';

/** As tall as the tallest phones; a shorter one crops the foot of it. */
const SIZE = { width: 1080, height: 2400 };

// The white clock of the dark theme's status bar stands on the blossom.
const SHADE = Buffer.from(`<svg width="${SIZE.width}" height="${SIZE.height}">
  <linearGradient id="shade" x2="0" y2="1"><stop stop-color="#0a1f1b" stop-opacity="0.8"/><stop offset="1" stop-color="#0a1f1b" stop-opacity="0"/></linearGradient>
  <rect width="100%" height="9%" fill="url(#shade)"/>
</svg>`);

const scenes = await openScenes();
await Promise.all(['night', 'day'].map(async (time) => {
  const { png } = await scenes.render(`home-garden/render.html?width=${SIZE.width}&height=${SIZE.height}&time=${time}`, SIZE);
  // Slightly out of focus, so the cushion stands in front of it.
  await sharp(png)
    .composite(time === 'night' ? [{ input: SHADE }] : [])
    .blur(1.6)
    .webp({ quality: 72, effort: 6 })
    .toFile(join(IMAGES, `home-garden-${time}.webp`));
}));
await scenes.close();
