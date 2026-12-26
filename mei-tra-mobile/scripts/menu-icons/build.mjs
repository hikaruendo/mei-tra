#!/usr/bin/env node
/**
 * Draws the pictures in the home's menu bar in assets/images/menu, for both themes, as shadows on
 * lit shoji paper in a round window, like the cherry branches' shadows on the home.
 *
 * Usage, after `npm ci` here: node scripts/menu-icons/build.mjs [folder]
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

const IMAGES = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '../../assets/images/menu');

/** Shown 48 points wide, on screens of up to three pixels a point. */
const PIXELS = 144;

/** The light theme takes the paper and the frame of the home's shoji (scripts/home-garden/build.mjs). */
const COLOURS = {
  dark: { light: '#ffe2a0', edge: '#c98f3a', shadow: '#2a1710', petal: '#a8344c' },
  light: { light: '#fbf6e6', edge: '#e2d9bd', shadow: '#6b4a2c', petal: '#c65a76' },
};

const PETAL = 'M0 0C-.62-.28-.66-.82-.24-1L0-.82L.24-1C.66-.82 .62-.28 0 0Z';
const SPADE = 'M0-16C5-8 15-3 15 6C15 13 7 15 2.5 10C3 14 4.5 16 7 18H-7C-4.5 16-3 14-2.5 10C-7 15-15 13-15 6C-15-3-5-8 0-16Z';

const around = (count, draw) => Array.from({ length: count }, (_, i) => `<g transform="rotate(${(i * 360) / count})">${draw}</g>`).join('');

const blossom = (x, y, r, petal, heart, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${r})">
  ${around(5, `<path d="${PETAL}" fill="${petal}"/>`)}
  ${around(5, `<path d="M0 0V-.45" transform="rotate(36)" stroke="${heart}" stroke-width=".09"/>`)}
  <circle r=".16" fill="${heart}"/></g>`;

/** Ranking: the highest summit. */
const summit = (c) => `<path d="M0 82C20 74 32 50 39 33H57C64 50 76 74 96 82V96H0Z"/>
  <path d="M39 33H57L62 45L56 42L52 50L48 42L44 52L40 43L34 45Z" fill="${c.light}"/>
  ${blossom(72, 72, 13, c.petal, c.light, 12)}`;

/** Records: strips of verse hung on a cherry branch. */
const strips = (c) => `<path d="M96 12C70 24 40 14 0 26V31C40 21 72 30 96 19Z"/>
  ${[[17, 36, 38], [39, 33, 52], [62, 32, 42]].map(([x, y, height]) => `<path d="M${x + 8} ${y - 10}V${y + 2}" stroke="${c.shadow}" stroke-width="1.8"/>
  <rect x="${x}" y="${y}" width="17" height="${height}"/>
  <path d="M${x + 8.5} ${y + 7}V${y + height - 8}" stroke="${c.light}" stroke-width="2.6"/>`).join('')}
  ${blossom(34, 24, 11, c.petal, c.light, 8)}${blossom(80, 20, 10, c.petal, c.light, 30)}`;

/** Rules: a scroll of the suits, as in the tutorial's picture. */
const scroll = (c) => `<path d="M20 28H70V68H20Z"/><rect x="14" y="20" width="7" height="56" rx="2"/>
  <rect x="66" y="20" width="15" height="56" rx="2"/><rect x="71" y="13" width="5" height="70"/>
  <path d="${SPADE}" transform="translate(43 47) scale(.95)" fill="${c.light}"/>
  ${blossom(24, 72, 12, c.petal, c.light)}`;

/** AI chat: a speech bubble, with blossoms for the dots. */
const words = (c) => `<path d="M48 17C69 17 82 29 82 45S69 72 48 72L41 71.5C36 78 30 82 21 83C26 77 28 71 28 66C19 62 14 54 14 45C14 29 27 17 48 17Z"/>
  ${blossom(30, 45, 10, c.light, c.petal)}${blossom(48, 45, 10, c.light, c.petal, 24)}${blossom(66, 45, 10, c.light, c.petal, 48)}`;

/** Options: a water wheel turning in the garden's stream. */
const wheel = (c) => `<g transform="translate(48 48)"><circle r="24" fill="none" stroke="${c.shadow}" stroke-width="7"/>
  ${around(12, '<rect x="-4" y="-35" width="8" height="9"/>')}${around(6, '<rect x="-2" y="-24" width="4" height="22"/>')}</g>
  <path d="M0 80Q12 74 24 80T48 80T72 80T96 80V96H0Z"/>
  ${blossom(48, 48, 12, c.petal, c.light)}`;

const ICONS = { ranking: summit, records: strips, rules: scroll, chat: words, options: wheel };

const picture = (c, draw) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${PIXELS * 4}" height="${PIXELS * 4}" viewBox="0 0 96 96"><defs>
  <radialGradient id="lamp" cx=".5" cy=".4" r=".65"><stop stop-color="${c.light}"/><stop offset="1" stop-color="${c.edge}"/></radialGradient>
  <clipPath id="window"><circle cx="48" cy="48" r="45"/></clipPath>
  <filter id="far"><feGaussianBlur stdDeviation=".9"/></filter></defs>
  <circle cx="48" cy="48" r="45" fill="url(#lamp)"/>
  <g clip-path="url(#window)" fill="${c.shadow}">
    <path d="M25 0V96M71 0V96M0 25H96M0 71H96" stroke="${c.shadow}" stroke-width="1.6" opacity=".28"/>
    <g opacity=".35" filter="url(#far)">${[[84, 14, 10], [70, 8, 8], [10, 86, 9]].map(([x, y, r]) => blossom(x, y, r, c.shadow, c.shadow)).join('')}</g>
    ${draw(c)}
  </g>
  <circle cx="48" cy="48" r="45" fill="none" stroke="${c.shadow}" stroke-width="3.5"/></svg>`);

mkdirSync(IMAGES, { recursive: true });
await Promise.all(Object.entries(COLOURS).flatMap(([theme, colours]) =>
  Object.entries(ICONS).map(([name, draw]) => sharp(picture(colours, draw))
    .resize(PIXELS)
    .webp({ quality: 90, alphaQuality: 100 })
    .toFile(join(IMAGES, `${name}-${theme}.webp`)))));
