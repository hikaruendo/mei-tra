import type { Palette } from './palette';

/**
 * Component-facing colour surface.
 *
 * Every value is derived from `palette.ts` (the semantic layer mirroring the
 * web app's `--mt-*` tokens) — nothing is hard-coded here. Keeping these flat
 * names means the ~250 existing call sites did not have to churn, while the
 * values themselves now match the web design system exactly.
 *
 * Prefer `palette` in new code; this object exists so that components read a
 * short name at the point of use. Both come from `./themed`.
 */
export const colorsOf = (palette: Palette) => ({
  // Surfaces
  background: palette.surface.felt,
  backgroundElevated: palette.surface.raised,
  panel: palette.surface.raised,
  panelStrong: palette.surface.raised2,

  // Lines
  border: palette.border.hairline,

  // Text
  text: palette.text.primary,
  textMuted: palette.text.secondary,
  /** Text on a brass fill. Replaces the seven hard-coded `#fff` sites. */
  onAccent: palette.text.onAccent,
  /** Text on a danger fill. */
  onDanger: palette.text.onDanger,
  /** Text on a success fill. */
  onSuccess: palette.text.onSuccess,
  /** Text straight on `overlay`, with no panel under it. */
  onScrim: palette.text.onScrim,
  onScrimMuted: palette.text.onScrimMuted,

  // Accent (brass)
  gold: palette.accent.base,
  goldPressed: palette.accent.pressed,
  goldStrong: palette.accent.strong,
  goldText: palette.accent.text,
  goldSubtle: palette.accent.subtle,

  /** "It is your turn" — deliberately not brass. See palette.turn. */
  turnRing: palette.turn.ring,

  // Status
  danger: palette.status.danger,
  dangerSubtle: palette.status.dangerSubtle,
  dangerText: palette.status.dangerText,
  warning: palette.status.warning,
  success: palette.status.success,
  updateDot: palette.status.updateDot,

  // Physical card chrome (the artwork carries its own colours)
  card: palette.card.face,
  cardText: palette.card.ink,
  redSuit: palette.card.red,
  suitRed: palette.suitText.red,
  cardBack: palette.card.back,
  cardDisabled: palette.overlay.cardDisabled,

  overlay: palette.overlay.scrim,
  modalOverlay: palette.overlay.modalScrim,
});
