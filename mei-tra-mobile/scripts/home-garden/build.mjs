#!/usr/bin/env node
/**
 * Draws the pictures behind the home in assets/images, for both themes: the paper screens
 * (shoji) with the shadow of a cherry tree, the garden they open on, and the petals.
 *
 * Usage, after `npm ci` here: node scripts/home-garden/build.mjs [folder]
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

const IMAGES = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '../../assets/images');

/** As tall as the tallest phones; a shorter one crops the foot of it. */
const W = 1080;
const H = 2400;

/** The same drawing on every run. */
function seeded(seed) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, in: (low, high) => low + (high - low) * next(), side: () => (next() < 0.5 ? -1 : 1) };
}

const n = (value) => value.toFixed(1);

/** A branch with its twigs, as tapering outlines, and the blossoms along them. */
function cherry({ seed, x, y, angle, length, width, bloom = 23, droop = 0 }) {
  const random = seeded(seed);
  const wood = [];
  const blossoms = [];
  const flower = (fx, fy, r, gap) => {
    if (blossoms.every((o) => Math.hypot(fx - o.x, fy - o.y) > gap * (r + o.r))) {
      blossoms.push({ x: fx, y: fy, r, turn: random.in(0, 72), tone: random.next() });
    }
  };
  const grow = (x0, y0, angle0, long, wide, depth) => {
    const points = [[x0, y0]];
    let [px, py, a] = [x0, y0, angle0];
    let side = random.side();
    for (let i = 0; i < 10; i += 1) {
      a += random.in(-0.2, 0.2) + (angle0 - a) * 0.25 + droop * Math.cos(a);
      px += (Math.cos(a) * long) / 10;
      py += (Math.sin(a) * long) / 10;
      points.push([px, py]);
      if (depth < 3 && random.next() < 0.45) {
        const r = bloom * random.in(0.7, 1.2);
        const out = a + random.side() * 1.5;
        flower(px + Math.cos(out) * r, py + Math.sin(out) * r, r, 0.85);
      }
      if (depth > 0 && [2, 5, 7].includes(i)) {
        side = -side;
        grow(px, py, a + side * random.in(0.5, 0.85), long * random.in(0.42, 0.62) * (1.1 - i * 0.05), wide * (1 - i / 20) * 0.5, depth - 1);
      }
    }
    const edges = [[], []];
    points.forEach(([qx, qy], i) => {
      const [bx, by] = points[Math.max(0, i - 1)];
      const [cx, cy] = points[Math.min(points.length - 1, i + 1)];
      const t = Math.atan2(cy - by, cx - bx);
      const half = (wide * (1 - (0.82 * i) / 10)) / 2;
      edges[0].push(`${n(qx - Math.sin(t) * half)} ${n(qy + Math.cos(t) * half)}`);
      edges[1].unshift(`${n(qx + Math.sin(t) * half)} ${n(qy - Math.cos(t) * half)}`);
    });
    wood.push(`M${edges.flat().join('L')}Z`);
    for (let i = 2 + Math.floor(random.next() * 3); depth <= 1 && i > 0; i -= 1) {
      flower(px + random.in(-1.7, 1.7) * bloom, py + random.in(-1.7, 1.7) * bloom, bloom * random.in(0.8, 1.25), 0.72);
    }
  };
  grow(x, y, angle, length, width, 3);
  return { wood: wood.join(''), blossoms };
}

const PETAL_SHAPE = 'M0 0C-.55-.3-.6-.8-.22-1L0-.84L.22-1C.6-.8 .55-.3 0 0Z';
const TURNS = [0, 72, 144, 216, 288];

const shadowOf = ({ wood, blossoms }) => `<path d="${wood}"/>${blossoms.map(({ x, y, r, turn }) =>
  `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(turn)}) scale(${n(r)})">${TURNS.map((t) => `<path d="${PETAL_SHAPE}" transform="rotate(${t})"/>`).join('')}</g>`).join('')}`;

const inBloom = ({ wood, blossoms }, { bark, tones, heart }) => `<path d="${wood}" fill="${bark}"/>${blossoms.map(({ x, y, r, turn, tone }) =>
  `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(turn)}) scale(${n(r)})" fill="${tones[Math.floor(tone * tones.length)]}">${TURNS.map((t) => `<path d="${PETAL_SHAPE}" transform="rotate(${t})" stroke="${heart}" stroke-opacity=".35" stroke-width=".035"/>`).join('')}<g stroke="${heart}" stroke-width=".04" stroke-opacity=".75">${TURNS.map((t) => `<path d="M0 0V-.42" transform="rotate(${t + 36})"/>`).join('')}</g><circle r=".09" fill="${heart}"/></g>`).join('')}`;

const svg = (defs, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>
  <filter id="far" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>
  <filter id="glow" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="60"/></filter>
  ${defs}</defs>${body}</svg>`);

const grain = (id, opacity) => `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .02" numOctaves="5" seed="8"/><feColorMatrix values="0 0 0 0 .3 0 0 0 0 .2 0 0 0 0 .1 ${opacity} 0 0 0 ${-opacity * 0.4}"/></filter>`;

const OVERHEAD = cherry({ seed: 2, x: 1120, y: 150, angle: 2.85, length: 900, width: 38, bloom: 23 });
const RISING = cherry({ seed: 24, x: -40, y: 2010, angle: -0.42, length: 820, width: 30 });

const SHOJI = {
  dark: { lit: '#cfa763', edge: '#6b4720', frame: '#24150b', shadow: '#2a1608', shade: [0.6, 0.5] },
  light: { lit: '#fbf6e6', edge: '#e2d9bd', frame: '#6b4a2c', shadow: '#6d6a55', shade: [0.38, 0.32] },
};

/** Two screens that meet in the middle, where the app parts them. */
function shoji({ lit, edge, frame, shadow, shade }) {
  const upright = (x, width) => `<rect x="${x}" width="${width}" height="${H}"/>`;
  return svg(
    `<radialGradient id="paper" cx=".5" cy=".38" r=".75"><stop stop-color="${lit}"/><stop offset="1" stop-color="${edge}"/></radialGradient>${grain('fibre', 0.9)}`,
    `<rect width="${W}" height="${H}" fill="url(#paper)"/><rect width="${W}" height="${H}" filter="url(#fibre)" opacity=".5"/>
    ${[OVERHEAD, RISING].map((tree, i) => `<g fill="${shadow}" opacity="${shade[i]}" filter="url(#soft)">${shadowOf(tree)}</g>`).join('')}
    <g fill="${frame}">${[182, 357, 716, 891].map((x) => upright(x, 7)).join('')}${Array.from({ length: 8 }, (_, i) => `<rect y="${210 + i * 300}" width="${W}" height="7"/>`).join('')}
    ${upright(0, 22)}${upright(516, 48)}${upright(W - 22, 22)}</g><rect x="539" width="2" height="${H}" fill="#000" opacity=".55"/>`,
  );
}

const GARDEN = {
  dark: {
    sky: ['#071a22', '#12383d', '#3f6660'], hills: ['#2f5654', '#1d4442', '#10302d'], mist: '#8fb0a0', water: ['#21494a', '#0b2424'],
    disc: '#f3e6bd', glow: 0.5, gold: '#c9a34e', bank: '#0a211d', leaf: '#16392f', stone: ['#5d6b63', '#2f3d38'], lamp: '#ffcf7a',
    bark: '#1c1210', farBark: '#1a2a28', tones: ['#f3d3da', '#e9bcc8', '#f9e8eb', '#d9a3b3'], farTones: ['#8c7480', '#75626f'], heart: '#a9805a',
  },
  light: {
    sky: ['#a9cbd2', '#d3e3de', '#f6eedb'], hills: ['#b5ccbf', '#8fb29f', '#648f7a'], mist: '#fffaf0', water: ['#c5dcd5', '#7fa99d'],
    disc: '#fffbee', glow: 0.7, gold: '#b9924a', bank: '#4b7560', leaf: '#5d8a70', stone: ['#b9bfb4', '#7f8b82'], lamp: '#fff0c4',
    bark: '#4a2f26', farBark: '#8a7468', tones: ['#f5cdd7', '#ecb4c3', '#fdebef', '#e29db1'], farTones: ['#eed3d9', '#e6c3cc'], heart: '#a06a4a',
  },
};

/** A pond under cherry trees, by moonlight or in the morning. Calm in the middle, for the plates. */
function garden(c) {
  const stops = (colours) => colours.map((colour, i) => `<stop offset="${i / (colours.length - 1)}" stop-color="${colour}"/>`).join('');
  const down = (id, colours) => `<linearGradient id="${id}" x2="0" y2="1">${stops(colours)}</linearGradient>`;
  const hill = (d, i) => `<path d="${d}" fill="url(#hill${i})"/>`;
  const clouds = (x, y, rows, opacity) => `<g fill="${c.gold}" opacity="${opacity}">${rows.map(([dx, w], i) => `<rect x="${x + dx}" y="${y + i * 40}" width="${w}" height="34" rx="17"/>`).join('')}</g>`;
  const far = [
    cherry({ seed: 7, x: -40, y: 330, angle: 0.35, length: 560, width: 20, bloom: 15, droop: 0.05 }),
    cherry({ seed: 31, x: 1130, y: 1500, angle: 3.5, length: 520, width: 20, bloom: 15 }),
  ];
  const near = [OVERHEAD, cherry({ seed: 41, x: -50, y: 2330, angle: -0.5, length: 720, width: 32, bloom: 23 })];
  const ripple = Array.from({ length: 15 }, (_, i) => {
    const wide = 60 + 90 * Math.abs(Math.sin(i * 2.1)) + i * 6;
    return `<rect x="${n(620 - wide / 2 + 20 * Math.sin(i * 1.7))}" y="${1680 + i * 27}" width="${n(wide)}" height="${5 + i * 0.4}" rx="4" opacity="${n(0.75 - i * 0.04)}"/>`;
  }).join('');
  return svg(
    `${down('sky', c.sky)}${down('water', c.water)}
    ${c.hills.map((colour, i) => `<linearGradient id="hill${i}" x2="0" y2="1"><stop stop-color="${colour}"/><stop offset="1" stop-color="${c.mist}" stop-opacity="${i === 2 ? 0.5 : 0.75}"/></linearGradient>`).join('')}
    <linearGradient id="stone"><stop stop-color="${c.stone[0]}"/><stop offset="1" stop-color="${c.stone[1]}"/></linearGradient>${grain('washi', 0.5)}`,
    `<rect width="${W}" height="1660" fill="url(#sky)"/>
    <circle cx="560" cy="600" r="220" fill="${c.disc}" opacity="${c.glow}" filter="url(#glow)"/><circle cx="560" cy="600" r="150" fill="${c.disc}"/>
    ${clouds(-60, 610, [[0, 420], [-30, 560], [40, 380]], 0.3)}${clouds(620, 800, [[80, 480], [0, 600]], 0.26)}
    ${hill('M0 1330C160 1200 300 1180 430 1260C580 1130 760 1090 900 1190C980 1150 1040 1150 1080 1170V1660H0Z', 0)}
    ${hill('M0 1440C120 1370 260 1390 380 1450C520 1370 700 1360 860 1430C950 1390 1030 1380 1080 1390V1660H0Z', 1)}
    ${hill('M0 1560C90 1500 190 1520 260 1560C420 1520 560 1560 700 1570C840 1510 980 1500 1080 1530V1660H0Z', 2)}
    <g filter="url(#far)">${far.map((tree) => inBloom(tree, { bark: c.farBark, tones: c.farTones, heart: c.farTones[1] })).join('')}</g>
    <rect y="1640" width="${W}" height="${H - 1640}" fill="url(#water)"/><g fill="${c.disc}">${ripple}</g>
    <g fill="none" stroke="${c.mist}" stroke-width="3" stroke-linecap="round" opacity=".35"><path d="M60 1760H330M20 1850H210M420 1905H560M130 1960H420M800 1800H1040"/></g>
    <path d="M1080 1890C960 1870 860 1910 790 1990C700 2050 560 2060 470 2130C330 2170 150 2160 0 2210V2400H1080Z" fill="${c.bank}"/>
    <g fill="${c.leaf}"><ellipse cx="1010" cy="1990" rx="150" ry="92"/><ellipse cx="700" cy="2160" rx="170" ry="86"/><ellipse cx="520" cy="2230" rx="130" ry="66"/></g>
    <g transform="translate(870 1770)"><circle cx="0" cy="118" r="120" fill="${c.lamp}" opacity=".4" filter="url(#glow)"/><g fill="url(#stone)">
      <path d="M-14-30C-24-14-14 0 0 0S24-14 14-30L0-52Z"/><path d="M-118 62C-70 44-34 20-26 0H26C34 20 70 44 118 62L104 82H-104Z"/><path d="M-62 82H62V158H-62Z"/><path d="M-92 158H92L64 192H-64Z"/><path d="M-32 192H32L40 330H-40Z"/><path d="M-84 330H84L98 372H-98Z"/></g>
      <path d="M-34 94H34V148H-34Z" fill="${c.lamp}"/><path d="M0 94V148M-34 121H34" stroke="${c.stone[1]}" stroke-width="6"/></g>
    <g fill="${c.leaf}"><ellipse cx="800" cy="2150" rx="110" ry="60"/><ellipse cx="985" cy="2170" rx="140" ry="80"/></g>
    ${near.map((tree) => inBloom(tree, c)).join('')}
    <rect width="${W}" height="${H}" filter="url(#washi)" opacity=".35"/>`,
  );
}

const petal = (flesh, fold) => Buffer.from(`<svg width="96" height="96" viewBox="0 0 96 96">
  <radialGradient id="flesh" gradientUnits="userSpaceOnUse" cx="48" cy="84" r="76">${flesh.map((colour, i) => `<stop offset="${[0, 0.28, 0.7, 1][i]}" stop-color="${colour}"/>`).join('')}</radialGradient>
  <linearGradient id="fold" x2="1" y2="0.3"><stop stop-color="${fold}" stop-opacity="0.34"/><stop offset="0.5" stop-color="${fold}" stop-opacity="0"/></linearGradient>
  ${['flesh', 'fold'].map((fill) => `<path d="M48 88C30 80 17 56 22 32C24 20 32 11 40 9C44 10 46 14 48 19C51 14 54 10 58 10C67 13 74 23 75 35C78 58 66 80 48 88Z" fill="url(#${fill})"/>`).join('')}
  <path d="M48 84C46 62 47 44 48 24M46 80C38 62 33 48 32 32M50 80C58 64 63 50 64 34" fill="none" stroke="#d98aa2" stroke-opacity="0.3" stroke-width="1.2"/>
</svg>`);
/** Deeper by day, or they are lost on the white paper. */
const PETALS = {
  dark: petal(['#e58aa6', '#f3bccb', '#fbe4ea', '#f6cfd9'], '#8d4a60'),
  light: petal(['#d95f86', '#ea93ae', '#f3b5c7', '#e890ab'], '#8d2f52'),
};

const save = (picture, name, quality) => picture.webp({ quality, effort: 6 }).toFile(join(IMAGES, `home-${name}.webp`));
await Promise.all(['dark', 'light'].flatMap((theme) => [
  save(sharp(shoji(SHOJI[theme])), `shoji-${theme}`, 72),
  save(sharp(garden(GARDEN[theme])), `garden-${theme}`, 74),
  save(sharp(PETALS[theme]).blur(0.8), `petal-far-${theme}`, 90),
  // The near ones are out of focus.
  save(sharp(PETALS[theme]).blur(3.5), `petal-near-${theme}`, 90),
]));
