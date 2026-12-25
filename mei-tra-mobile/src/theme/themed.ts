import { createContext, useContext } from 'react';

import { colorsOf } from './colors';
import { darkPalette, lightPalette, type Palette } from './palette';

export const THEME_NAMES = ['dark', 'light'] as const;
export type ThemeName = (typeof THEME_NAMES)[number];
export const DEFAULT_THEME: ThemeName = 'dark';

const themeOf = (name: ThemeName, palette: Palette) => ({
  name,
  palette,
  colors: colorsOf(palette),
  /** Indexed by the `Team` value (0 | 1). See palette.team. */
  teamColors: palette.team,
});
export type Theme = ReturnType<typeof themeOf>;

export const themes: Record<ThemeName, Theme> = {
  dark: themeOf('dark', darkPalette),
  light: themeOf('light', lightPalette),
};

/** Set by AppearanceProvider. */
export const ThemeContext = createContext<Theme>(themes[DEFAULT_THEME]);

export const useTheme = () => useContext(ThemeContext);

/**
 * A `StyleSheet.create` that needs colours: returns a hook giving the styles of
 * the current theme, built once per theme.
 */
export function themedStyles<T>(create: (theme: Theme) => T): () => T {
  const built = new Map<ThemeName, T>();
  return function useThemedStyles() {
    const theme = useTheme();
    let styles = built.get(theme.name);
    if (styles === undefined) {
      styles = create(theme);
      built.set(theme.name, styles);
    }
    return styles;
  };
}
