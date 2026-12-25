import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_THEME, THEME_NAMES, type ThemeName } from '@/theme/themed';

const THEME_KEY = 'meitra.theme';

export async function loadStoredTheme(): Promise<ThemeName> {
  try {
    const stored = await AsyncStorage.getItem(THEME_KEY);
    return THEME_NAMES.find((name) => name === stored) ?? DEFAULT_THEME;
  } catch (error) {
    console.warn('[Appearance] Failed to read the theme:', error);
    return DEFAULT_THEME;
  }
}

export async function storeTheme(theme: ThemeName): Promise<void> {
  try {
    await AsyncStorage.setItem(THEME_KEY, theme);
  } catch (error) {
    console.warn('[Appearance] Failed to save the theme:', error);
  }
}
