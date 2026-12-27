/**
 * Layer 1 — the raw palette, mirrored from the web app's `--mt-raw-*` tokens
 * (mei-tra-frontend/styles/base/variables.scss).
 *
 * These are theme-independent hex values. Components must never import from
 * here; they read a role of the current theme through `./themed`.
 */
export const raw = {
  felt900: '#0e2a21',
  felt800: '#12352a',
  felt700: '#173d30',

  // The daylight felt.
  sage500: '#96ab90',

  pale100: '#f4f0e3',
  pale200: '#e9e5d5',
  pale300: '#dad5c2',

  brass300: '#e0c784',
  brass500: '#c9a34e',
  brass600: '#a9863b',
  brass700: '#8a6c2e',
  brass750: '#826527',
  brass800: '#6d5524',
  brass900: '#4a3a18',

  ivory: '#ece6d6',
  sage: '#a9b7a6',

  ink900: '#23281f',
  ink700: '#33392d',
  ink600: '#4a5142',

  cardRed: '#c0362c',
  cardRedDark: '#9e2a22',
  cardRedMedium: '#e88b80',
  cardRedLight: '#eda79d',

  // Brighter and more saturated than the card reds above. Those are ink for an
  // ivory card face; this is a solid disc that has to catch the eye on felt.
  alert500: '#d93a2b',
  alert600: '#b3271b',

  // Wakatake (young bamboo) and fuji (wisteria): the two room modes. Neither is
  // a suit, a team or a status colour.
  wakatake300: '#9ad9b4',
  wakatake800: '#1f6142',
  fuji300: '#cdb8f0',
  fuji800: '#583b8a',

  // Ground colour of assets/table/zabuton-nishijin.webp.
  cloth700: '#6b231c',
  cloth500: '#9c332a',
} as const;
