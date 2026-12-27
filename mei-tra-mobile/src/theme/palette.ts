import { raw } from './raw';

/**
 * Layer 2 — semantic colour roles, mirrored from the web app's `--mt-*` tokens.
 *
 * Components read the current one through `useTheme` / `themedStyles`
 * (./themed), never from here: a value read at import time would not follow a
 * change of theme.
 */
export const darkPalette = {
  surface: {
    felt: raw.felt900,
    raised: raw.felt800,
    raised2: raw.felt700,
  },

  text: {
    primary: raw.ivory,
    secondary: raw.sage,
    // Text sitting on an accent (brass) fill.
    onAccent: raw.felt800,
    // Text sitting on a danger fill. Mode-stable on web.
    onDanger: raw.ivory,
    onSuccess: raw.felt900,
    // Mode-stable: text on the cushion's cloth, and straight on a dark scrim.
    onCloth: raw.ivory,
    onScrim: raw.ivory,
    onScrimMuted: raw.sage,
  },

  accent: {
    base: raw.brass500,
    strong: raw.brass300,
    /** Brass as TEXT. Daylight needs a deeper tone for it than for a fill or a line. */
    text: raw.brass500,
    pressed: raw.brass600,
    subtle: 'rgba(201, 163, 78, 0.14)',
  },

  /**
   * The Nishijin cloth of the cushion the cards are played on. A woven
   * decoration on the screens outside the table, and the ground of the plate
   * that starts a match: never an ordinary button or a warning.
   * Mobile only; the web has the cloth as artwork alone.
   */
  cloth: {
    base: raw.cloth700,
    lit: raw.cloth500,
    weave: raw.brass500,
  },

  /** Drawn brass objects (the tassel, the cards on the plates), lit from the left. Mode-stable. */
  brass: {
    lit: raw.brass300,
    base: raw.brass500,
    shade: raw.brass600,
  },

  border: {
    hairline: 'rgba(236, 230, 214, 0.12)',
    focus: raw.brass500,
  },

  /**
   * "It is your turn", in two roles that need opposite treatment.
   *
   * Neither is `accent`: brass is the ambient accent of every panel, badge and
   * button, so the turn cue was one more gold thing among many.
   *
   * `clockDisc` is a SOLID fill carrying an ivory dial, so it is picked for
   * the dial to read on it (ivory on brass was 2.09:1; on this red, 4.01:1).
   * `ring` is a HAIRLINE seen against the panel it outlines, so it is picked
   * for the panel and goes pale — the same reasoning as `team[0]` below.
   *
   * Mirrors the web `--mt-turn-*` tokens.
   */
  turn: {
    clockDisc: raw.alert500,
    clockDial: raw.ivory,
    ring: raw.cardRedMedium,
  },

  status: {
    danger: '#c0362c',
    dangerSubtle: 'rgba(192, 54, 44, 0.16)',
    success: '#6fb98f',
    warning: '#e0c784',
    /**
     * The operator changed the status of the player's inquiry. The turn
     * clock's red, so every "look here" cue is one colour; brass would vanish
     * on the brass support button. Mirrors the web `--mt-update-dot`.
     */
    updateDot: raw.alert500,
    /**
     * Danger used as TEXT on the felt background.
     *
     * Deliberately lighter than `danger`. The web app colours error text with
     * `--mt-danger` (#c0362c) directly, which is ~3.2:1 against felt — below
     * WCAG AA. Matching web exactly here would be an accessibility regression,
     * so mobile keeps the ~7:1 tint. Revisit if web fixes its own contrast.
     */
    dangerText: '#ffb0a8',
  },

  /**
   * Physical card tokens — mode-stable on web ("a card's identity must not
   * shift with chrome theme"). These describe card *chrome* (chips, borders,
   * placeholders); the card artwork itself carries its own colours inside the
   * SVG and is deliberately left untouched.
   */
  card: {
    face: '#f4f0e3',
    ink: '#23281f',
    red: '#c0362c',
    back: '#173d30',
  },

  /**
   * Team identity. Indexed by the `Team` value (0 | 1) used across the
   * contracts, so `team[player.team]` reads naturally at call sites.
   *
   * NOTE: BOTH entries are intentionally LIGHT (web uses these as text
   * colours, not fills). Badges must therefore be outline-style — a tinted
   * border and matching text on a raised surface — never a solid fill with
   * white text.
   *
   * team[0] is raw.cardRedLight, not raw.cardRed: the card ink reads at 2.18:1
   * as text on surface.raised2, against 7.68:1 for the black side. Team
   * identity and card ink are separate roles — web splits them the same way,
   * as --mt-team-red vs --mt-card-red.
   */
  team: [raw.cardRedLight, '#c8d1c8'] as const,

  trump: {
    tra: '#e0b24a',
    herz: '#e07264',
    daiya: '#6fa0d6',
    club: '#86be6e',
    zuppe: '#c9c1b0',
  },

  /**
   * The two modes a room can be created in, told apart where they are compared.
   * Equal in weight: neither is a warning. `base` is the filled label and the
   * edge, `onBase` the text on that fill, `subtle` the ground of the panel.
   * Mobile only; the web has no such comparison.
   */
  mode: {
    normal: { base: raw.wakatake300, onBase: raw.felt900, subtle: 'rgba(154, 217, 180, 0.14)' },
    pro: { base: raw.fuji300, onBase: raw.felt900, subtle: 'rgba(205, 184, 240, 0.16)' },
  },

  overlay: {
    scrim: 'rgba(0, 0, 0, 0.7)',
    modalScrim: 'rgba(0, 0, 0, 0.38)',
    // Laid over a disabled card. Web uses `filter: brightness(.45) saturate(.3)`,
    // which React Native has no dependable cross-platform equivalent for.
    cardDisabled: 'rgba(14, 42, 33, 0.55)',
  },
} as const;

/** The same roles with a value per theme. */
type Roles<T> = {
  readonly [K in keyof T]: T[K] extends string ? string : Roles<T[K]>;
};
export type Palette = Roles<typeof darkPalette>;

/**
 * Daylight, mirrored from the web's `html[data-theme='light']`. Roles that are
 * not listed keep their dark value because they are mode-stable (cards, cloth,
 * drawn brass).
 *
 * Text roles are deeper than on the web: the app also puts them straight on the
 * felt, and they have to reach 4.5:1 there (palette.test.ts).
 */
export const lightPalette: Palette = {
  ...darkPalette,

  surface: {
    felt: raw.sage500,
    raised: raw.pale100,
    raised2: raw.pale300,
  },

  text: {
    ...darkPalette.text,
    primary: raw.ink900,
    secondary: raw.ink700,
    onAccent: raw.pale100,
    onSuccess: raw.pale100,
  },

  accent: {
    base: raw.brass750,
    strong: '#453615',
    text: '#453615',
    pressed: raw.brass800,
    subtle: 'rgba(169, 134, 59, 0.18)',
  },

  border: {
    hairline: 'rgba(35, 40, 31, 0.2)',
    focus: raw.brass750,
  },

  turn: {
    clockDisc: raw.alert600,
    clockDial: raw.pale100,
    ring: raw.cardRedDark,
  },

  status: {
    danger: raw.cardRedDark,
    dangerSubtle: 'rgba(158, 42, 34, 0.14)',
    success: '#183f29',
    warning: '#453615',
    updateDot: raw.alert600,
    dangerText: '#70180f',
  },

  team: [raw.cardRedDark, raw.ink900],

  trump: {
    tra: '#9a6e12',
    herz: '#b23a2e',
    daiya: '#2f5c8a',
    club: '#3e6b2e',
    zuppe: '#4a4436',
  },

  mode: {
    normal: { base: raw.wakatake800, onBase: raw.pale100, subtle: 'rgba(31, 97, 66, 0.12)' },
    pro: { base: raw.fuji800, onBase: raw.pale100, subtle: 'rgba(88, 59, 138, 0.12)' },
  },
};
