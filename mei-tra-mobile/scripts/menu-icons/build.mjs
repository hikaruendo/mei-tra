#!/usr/bin/env node
/**
 * Draws the pictures in the home's menu bar in assets/images/menu, for both themes, as a woodblock
 * print of the garden behind the home: flat colours without outlines, edges cut by hand, paper grain.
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

const COLOURS = {
  dark: {
    moon: '#f1dfae', mountain: ['#42707c', '#7fa9a0'], snow: '#f7eee0', cloud: '#cfa858',
    bark: '#8a6250', wood: '#b58a5c', woodShade: '#7d583c', paper: '#f1e4c6', paperShade: '#cdb689',
    red: '#b4493d', ink: '#2c1d19', water: '#6ea39c', foam: '#e6efe4',
    blossoms: ['#f6d5dd', '#e59db2', '#fbe9ed'], heart: '#a8566c',
  },
  light: {
    moon: '#e9c878', mountain: ['#3d6873', '#8db3a8'], snow: '#fffaf0', cloud: '#c39a4c',
    bark: '#5a3b30', wood: '#a5794c', woodShade: '#6b4a2c', paper: '#e5cf9e', paperShade: '#b89a66',
    red: '#a8402f', ink: '#2c1d19', water: '#6d9f95', foam: '#f7f7ea',
    blossoms: ['#efafc0', '#e18ba4', '#f6cbd6'], heart: '#96405a',
  },
};

const PETAL = 'M0 0C-.62-.28-.66-.82-.24-1L0-.82L.24-1C.66-.82 .62-.28 0 0Z';
const TURNS = [0, 72, 144, 216, 288];

const blossom = (c, x, y, r, tone = 0, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${r})">
  ${TURNS.map((t) => `<path d="${PETAL}" transform="rotate(${t})" fill="${c.blossoms[tone]}"/>`).join('')}
  ${TURNS.map((t) => `<path d="M0 0V-.42" transform="rotate(${t + 36})" stroke="${c.heart}" stroke-width=".08"/>`).join('')}
  <circle r=".15" fill="${c.heart}"/></g>`;

/** Ranking: the highest summit, in front of the moon. */
const summit = (c) => `<circle cx="63" cy="33" r="24" fill="${c.moon}"/>
  <path d="M2 82C20 72 31 48 38 29C42 27 45 30 48 28C51 30 54 27 58 29C65 48 76 72 94 82Z" fill="url(#mountain)"/>
  <path d="M38 29C42 27 45 30 48 28C51 30 54 27 58 29C61 37 64 44 67 50L60 46L56 55L50 45L45 58L39 46L30 50C33 43 36 36 38 29Z" fill="${c.snow}"/>
  <g fill="${c.cloud}"><rect x="0" y="68" width="42" height="7" rx="3.5"/><rect x="10" y="77" width="58" height="7" rx="3.5"/><rect x="50" y="86" width="42" height="6" rx="3"/></g>
  ${blossom(c, 80, 72, 12, 0, 12)}${blossom(c, 67, 82, 8, 1, 40)}`;

/** Records: strips of verse hung on a cherry branch. */
const strips = (c) => `<path d="M96 8C78 12 66 20 48 19C32 18 20 23 3 20C18 28 34 25 48 26C68 27 80 21 96 17Z" fill="${c.bark}"/>
  <g stroke="${c.red}" stroke-width="1.8"><path d="M19 22V34M47 22V34M76 18V34"/></g>
  <rect x="10" y="32" width="18" height="36" fill="${c.paper}"/><rect x="38" y="32" width="18" height="48" fill="${c.red}"/><rect x="67" y="32" width="18" height="60" fill="${c.cloud}"/>
  <g fill="none" stroke-linecap="round" stroke-width="3.2"><path d="M19 41V60" stroke="${c.ink}"/><path d="M47 41V70" stroke="${c.paper}"/><path d="M76 41V81" stroke="${c.ink}"/></g>
  ${blossom(c, 33, 20, 12, 0, 8)}${blossom(c, 62, 15, 10, 1, 30)}${blossom(c, 88, 24, 9, 2, -10)}${blossom(c, 9, 27, 8, 1, 20)}`;

const SPADE = 'M0-16C5-8 15-3 15 6C15 13 7 15 2.5 10C3 14 4.5 16 7 18H-7C-4.5 16-3 14-2.5 10C-7 15-15 13-15 6C-15-3-5-8 0-16Z';

/** Rules: a scroll of the suits, as in the tutorial's picture. */
const scroll = (c) => `<rect x="11" y="24" width="68" height="50" fill="${c.paper}"/>
  <path d="M11 24H79V30H11ZM11 68H79V74H11Z" fill="${c.red}"/>
  <path d="${SPADE}" transform="translate(30 48) scale(.82)" fill="${c.ink}"/>
  <path d="M55 37V61M46 37V55" stroke="${c.ink}" stroke-width="3.2" stroke-linecap="round"/>
  <rect x="75" y="9" width="6" height="80" rx="2" fill="${c.woodShade}"/><rect x="6" y="15" width="5" height="68" rx="2" fill="${c.woodShade}"/>
  <rect x="67" y="18" width="22" height="62" rx="2" fill="${c.paperShade}"/><rect x="67" y="18" width="9" height="62" fill="${c.paper}"/>
  <path d="M67 18H89V25H67ZM67 73H89V80H67Z" fill="${c.red}"/>
  ${blossom(c, 17, 76, 12, 0, -8)}${blossom(c, 32, 83, 8.5, 1, 24)}`;

/** AI chat: words on the air, with blossoms for the dots. */
const words = (c) => `<path d="M48 11C75 11 92 25 92 44C92 63 75 76 48 76C43 76 39 75.5 35 75C29 82 21 87 10 88C15 82 18 76 18 69C9 63 4 54 4 44C4 25 21 11 48 11Z" fill="${c.paper}"/>
  <path d="M5 52H43A4 4 0 0 1 43 60H59A4 4 0 0 1 59 68H17C9 62 5.5 57 5 52Z" fill="${c.cloud}" opacity=".55"/>
  ${blossom(c, 25, 40, 11, 1, 0)}${blossom(c, 48, 40, 11, 1, 24)}${blossom(c, 71, 40, 11, 1, 48)}`;

/** Options: a water wheel turning in the garden's stream. */
const wheel = (c) => {
  const each = (count, draw) => Array.from({ length: count }, (_, i) => `<g transform="rotate(${(i * 360) / count})">${draw}</g>`).join('');
  return `<g transform="translate(48 46)">${each(12, `<rect x="-5" y="-44" width="10" height="12" fill="${c.woodShade}"/>`)}
    <circle r="33" fill="none" stroke="${c.wood}" stroke-width="8"/>${each(12, `<rect x="-1.8" y="-31" width="3.6" height="20" fill="${c.wood}"/>`)}
    <circle r="19" fill="none" stroke="${c.woodShade}" stroke-width="3"/></g>
  ${blossom(c, 48, 46, 15, 0, 0)}
  <path d="M2 76C12 68 20 82 32 75C43 69 52 83 64 75C75 69 84 81 94 74V88C80 95 16 95 2 88Z" fill="${c.water}"/>
  <path d="M10 83C18 78 25 88 34 83M52 85C60 80 68 89 78 83" fill="none" stroke="${c.foam}" stroke-width="2.4" stroke-linecap="round"/>
  ${blossom(c, 80, 76, 8, 1, 20)}`;
};

const ICONS = { ranking: summit, records: strips, rules: scroll, chat: words, options: wheel };

const print = (c, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${PIXELS * 4}" height="${PIXELS * 4}" viewBox="-2 -2 100 100"><defs>
  <linearGradient id="mountain" x2="0" y2="1"><stop offset=".25" stop-color="${c.mountain[0]}"/><stop offset="1" stop-color="${c.mountain[1]}"/></linearGradient>
  <filter id="cut" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="4" result="hand"/>
    <feDisplacementMap in="SourceGraphic" in2="hand" scale="1.3" xChannelSelector="R" yChannelSelector="G" result="shape"/>
    <feTurbulence type="fractalNoise" baseFrequency=".25 .4" numOctaves="4" seed="8"/>
    <feColorMatrix values="0 0 0 0 .25 0 0 0 0 .15 0 0 0 0 .08 .42 0 0 0 -.15" result="grain"/>
    <feComposite in="grain" in2="shape" operator="in" result="fibre"/>
    <feMerge><feMergeNode in="shape"/><feMergeNode in="fibre"/></feMerge>
  </filter></defs><g filter="url(#cut)">${body}</g></svg>`);

mkdirSync(IMAGES, { recursive: true });
await Promise.all(Object.entries(COLOURS).flatMap(([theme, colours]) =>
  Object.entries(ICONS).map(([name, draw]) => sharp(print(colours, draw(colours)))
    .resize(PIXELS)
    .webp({ quality: 90, alphaQuality: 100 })
    .toFile(join(IMAGES, `${name}-${theme}.webp`)))));
