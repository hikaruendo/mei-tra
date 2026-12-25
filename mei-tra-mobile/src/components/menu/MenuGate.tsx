import { Redirect, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/context/LocaleContext';
import { t } from '@/i18n';
import type { MobileAuthUser } from '@/types/auth';
import { themedStyles, useTheme } from '@/theme/themed';

interface MenuGateProps {
  children: (user: MobileAuthUser, goHome: () => void) => ReactNode;
}

/** Waits for the account, or sends a signed-out visitor to sign in. */
export function MenuGate(props: MenuGateProps) {
  const { locale } = useLocale();
  // The React Compiler keeps parts whose props are unchanged, so without a new key
  // they would stay in the old language.
  return <AccountGate key={locale} {...props} />;
}

function AccountGate({ children }: MenuGateProps) {
  const { palette } = useTheme();
  const styles = useStyles();
  const router = useRouter();
  const { user, loading } = useAuth();
  if (user && !loading) return children(user, () => router.dismissTo('/home'));
  if (!loading) return <Redirect href="/sign-in" />;
  return (
    <Screen contentStyle={styles.center}>
      <ActivityIndicator color={palette.accent.base} size="large" />
      <Text accessibilityLiveRegion="polite" style={styles.text}>
        {t('rooms.loadingAccount')}
      </Text>
    </Screen>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  text: { color: palette.text.secondary, fontSize: 16 },
}));
