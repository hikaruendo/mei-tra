import type { FontSizePreset } from '@meitra/contracts/profile';

export const DEFAULT_FONT_SIZE_PRESET = 'standard';
export const FONT_SIZE_PRESET_ORDER = ['standard', 'xlarge'] as const;
export type DisplayFontSizePreset = (typeof FONT_SIZE_PRESET_ORDER)[number];

export const NORMALIZED_FONT_SIZE_PRESETS: Record<FontSizePreset, DisplayFontSizePreset> = {
  standard: 'standard',
  large: 'xlarge',
  xlarge: 'xlarge',
  xxlarge: 'xlarge',
};

export function isFontSizePreset(value: unknown): value is FontSizePreset {
  return value === 'standard' || value === 'large' || value === 'xlarge' || value === 'xxlarge';
}

export function normalizeFontSizePreset(value: unknown): DisplayFontSizePreset {
  return isFontSizePreset(value) ? NORMALIZED_FONT_SIZE_PRESETS[value] : DEFAULT_FONT_SIZE_PRESET;
}
