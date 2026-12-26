#!/usr/bin/env node
/**
 * Makes the pictures behind the home in assets/images: a garden photo by night for the dark
 * theme and by day for the light one, and the petals that fall over them.
 *
 * Both photos are free to use under the Unsplash License (https://unsplash.com/license):
 * - night: ayumi kubo, https://unsplash.com/photos/a-street-lined-with-blooming-trees-at-night-kViyV-GnEI8
 * - day: Yusheng Deng, https://unsplash.com/photos/red-bridge-and-torii-gate-t3GrQGwFX84
 *
 * Usage, after `npm ci` here: node scripts/home-garden/build.mjs
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

const IMAGES = join(dirname(fileURLToPath(import.meta.url)), '../../assets/images');

/** As tall as the tallest phones; a shorter one crops the foot of it. */
const SIZE = { width: 1080, height: 2400 };

/** `left` frames the blossom, and keeps the night's passers-by out of it. */
const PHOTOS = {
  night: { id: 'photo-1680011810663-7c825cafbbda', left: 2040, look: { brightness: 0.92 } },
  day: { id: 'photo-1617599137346-98e7c279ebe6', left: 270, look: { brightness: 1.06, saturation: 0.88 } },
};

// The white clock of the dark theme's status bar stands on the blossom.
const SHADE = Buffer.from(`<svg width="${SIZE.width}" height="${SIZE.height}">
  <linearGradient id="shade" x2="0" y2="1"><stop stop-color="#0a1f1b" stop-opacity="0.8"/><stop offset="1" stop-color="#0a1f1b" stop-opacity="0"/></linearGradient>
  <rect width="100%" height="9%" fill="url(#shade)"/>
</svg>`);

const PETAL = Buffer.from(`<svg width="96" height="96" viewBox="0 0 96 96">
  <radialGradient id="flesh" gradientUnits="userSpaceOnUse" cx="48" cy="84" r="76">
    <stop stop-color="#e58aa6"/><stop offset="0.28" stop-color="#f3bccb"/><stop offset="0.7" stop-color="#fbe4ea"/><stop offset="1" stop-color="#f6cfd9"/>
  </radialGradient>
  <linearGradient id="fold" x2="1" y2="0.3"><stop stop-color="#8d4a60" stop-opacity="0.34"/><stop offset="0.5" stop-color="#8d4a60" stop-opacity="0"/></linearGradient>
  <path d="M48 88C30 80 17 56 22 32C24 20 32 11 40 9C44 10 46 14 48 19C51 14 54 10 58 10C67 13 74 23 75 35C78 58 66 80 48 88Z" fill="url(#flesh)"/>
  <path d="M48 88C30 80 17 56 22 32C24 20 32 11 40 9C44 10 46 14 48 19C51 14 54 10 58 10C67 13 74 23 75 35C78 58 66 80 48 88Z" fill="url(#fold)"/>
  <path d="M48 84C46 62 47 44 48 24M46 80C38 62 33 48 32 32M50 80C58 64 63 50 64 34" fill="none" stroke="#d98aa2" stroke-opacity="0.3" stroke-width="1.2"/>
</svg>`);

for (const [time, { id, left, look }] of Object.entries(PHOTOS)) {
  const photo = await fetch(`https://images.unsplash.com/${id}?h=${SIZE.height}&q=90&fm=jpg&fit=max`);
  if (!photo.ok) throw new Error(`${id}: ${photo.status}`);
  const framed = await sharp(await photo.arrayBuffer()).extract({ left, top: 0, ...SIZE }).modulate(look).toBuffer();
  // Slightly out of focus, so the cushion stands in front of it.
  await sharp(framed)
    .composite(time === 'night' ? [{ input: SHADE }] : [])
    .blur(1.8)
    .webp({ quality: 70, effort: 6 })
    .toFile(join(IMAGES, `home-garden-${time}.webp`));
}
// The near petals are out of focus, as they would be in the photo.
await sharp(PETAL).blur(0.8).webp({ quality: 90 }).toFile(join(IMAGES, 'petal-far.webp'));
await sharp(PETAL).blur(3.5).webp({ quality: 90 }).toFile(join(IMAGES, 'petal-near.webp'));
