import { Redirect, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { MenuBackdrop } from './MenuBackdrop';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/context/LocaleContext';
import { t } from '@/i18n';
import type { MobileAuthUser } from '@/types/auth';
import { palette } from '@/theme/palette';

interface MenuGateProps {
  children: (user: MobileAuthUser, goHome: () => void) => ReactNode;
}

/** Waits for the account, or sends a signed-out visitor to sign in. */
export function MenuGate({ children }: MenuGateProps) {
  useLocale();
  const router = useRouter();
  const { user, loading } = useAuth();
  if (user && !loading) return children(user, () => router.dismissTo('/home'));
  if (!loading) return <Redirect href="/sign-in" />;
  return (
    <Screen backdrop={<MenuBackdrop />} contentStyle={styles.center}>
      <ActivityIndicator color={palette.menu.title} size="large" />
      <Text accessibilityLiveRegion="polite" style={styles.text}>
        {t('rooms.loadingAccount')}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  text: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: palette.menu.plate[0],
    color: palette.text.primary,
    fontSize: 16,
    overflow: 'hidden',
  },
});
