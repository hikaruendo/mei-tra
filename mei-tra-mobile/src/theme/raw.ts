/**
 * Layer 1 — the raw palette, mirrored from the web app's `--mt-raw-*` tokens
 * (mei-tra-frontend/styles/base/variables.scss).
 *
 * These are theme-independent hex values. Components must never import from
 * here; consume `palette.ts` instead so a light theme can be added later by
 * swapping one file.
 */
export const raw = {
  felt900: '#0e2a21',
  felt800: '#12352a',
  felt700: '#173d30',
  felt600: '#1b4a3a',

  pale100: '#f4f0e3',
  pale200: '#e9e5d5',
  pale300: '#dad5c2',

  brass300: '#e0c784',
  brass500: '#c9a34e',
  brass600: '#a9863b',
  brass700: '#8a6c2e',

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

  // Menu screens outside the game table (mobile only): a brighter hall green,
  // gilt frames, and an ember button.
  hall950: '#03240f',
  hall900: '#063a16',
  hall700: '#14600f',
  hall500: '#3f9410',
  baize700: '#0b4130',
  baize600: '#115240',
  jade700: '#0d5c28',
  jade600: '#1a7534',
  gilt300: '#ffe58a',
  gilt500: '#e2b631',
  gilt700: '#8f6d12',
  ember300: '#ffa04d',
  ember500: '#c9450a',
  ember700: '#962a03',
  cream: '#fff6dc',
} as const;
