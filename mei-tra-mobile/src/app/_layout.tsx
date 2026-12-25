import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { PropsWithChildren } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LaunchGate } from '@/components/app/LaunchGate';
import { LocaleScreen } from '@/components/app/LocaleScreen';
import { AppearanceProvider } from '@/context/AppearanceContext';
import { LocaleProvider } from '@/context/LocaleContext';
import { type ThemeName, useTheme } from '@/theme/themed';

const statusBarStyle = (theme: ThemeName) => (theme === 'dark' ? 'light' : 'dark');

function NavigationTheme({ children }: PropsWithChildren) {
  const { colors, name } = useTheme();
  const base = name === 'dark' ? DarkTheme : DefaultTheme;
  const value = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.gold,
      background: colors.background,
      card: colors.backgroundElevated,
      text: colors.text,
      border: colors.border,
      notification: colors.danger,
    },
  };
  return (
    <ThemeProvider value={value}>
      {children}
      <StatusBar style={statusBarStyle(name)} />
    </ThemeProvider>
  );
}

function AppStack() {
  const { colors, name } = useTheme();
  return (
    <Stack
      screenLayout={({ children }) => <LocaleScreen>{children}</LocaleScreen>}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
        // On iOS the stack, not <StatusBar>, decides the clock's colour, and its
        // default does not follow a theme change while the app is open.
        statusBarStyle: statusBarStyle(name),
      }}
    >
      {/* Keep iOS back swipes from taking over horizontal hand drags. */}
      <Stack.Screen name="room/[roomId]" options={{ gestureEnabled: false }} />
      <Stack.Screen name="tutorial" options={{ gestureEnabled: false }} />
    </Stack>
  );
}

// Required only once LaunchGate lets the app through: importing the auth module
// creates the Supabase client, which restores and refreshes the session.
function GatedAppProviders({ children }: PropsWithChildren) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AppProviders } = require('@/components/app/AppProviders') as typeof import('@/components/app/AppProviders');
  return <AppProviders>{children}</AppProviders>;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppearanceProvider>
        <NavigationTheme>
          <LocaleProvider>
            <LaunchGate>
              <GatedAppProviders>
                <AppStack />
              </GatedAppProviders>
            </LaunchGate>
          </LocaleProvider>
        </NavigationTheme>
      </AppearanceProvider>
    </SafeAreaProvider>
  );
}
