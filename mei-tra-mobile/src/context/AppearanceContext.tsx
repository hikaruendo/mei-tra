import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { Appearance, Platform } from 'react-native';

import { loadStoredTheme, storeTheme } from '@/lib/appearance-storage';
import { ThemeContext, type ThemeName, themes } from '@/theme/themed';

const SetThemeContext = createContext<((theme: ThemeName) => void) | null>(null);

/**
 * The chosen theme, kept on the device and not in the profile: the profile's
 * theme belongs to the web and is 'light' for accounts that never chose one.
 */
export function AppearanceProvider({ children }: PropsWithChildren) {
  // Nothing is drawn until the stored choice arrives, so the other theme never flashes.
  const [theme, setThemeState] = useState<ThemeName | null>(null);

  useEffect(() => {
    let active = true;
    void loadStoredTheme().then((stored) => {
      if (active) setThemeState(stored);
    });
    return () => {
      active = false;
    };
  }, []);

  // Alerts, keyboards and pickers are drawn by the OS, which has to be told.
  useEffect(() => {
    if (theme && Platform.OS !== 'web') Appearance.setColorScheme(theme);
  }, [theme]);

  const setTheme = useCallback((next: ThemeName) => {
    setThemeState(next);
    void storeTheme(next);
  }, []);

  if (!theme) return null;

  return (
    <SetThemeContext.Provider value={setTheme}>
      <ThemeContext.Provider value={themes[theme]}>{children}</ThemeContext.Provider>
    </SetThemeContext.Provider>
  );
}

export function useSetTheme() {
  const setTheme = useContext(SetThemeContext);
  if (!setTheme) throw new Error('useSetTheme must be used inside AppearanceProvider');
  return setTheme;
}
