import type { PropsWithChildren, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { themedStyles } from '@/theme/themed';

interface ScreenProps extends PropsWithChildren {
  contentStyle?: ViewStyle;
  /** Drawn behind the page over the whole screen, under the status bar too. */
  backdrop?: ReactNode;
}

export function Screen({ backdrop, children, contentStyle }: ScreenProps) {
  const styles = useStyles();
  return (
    <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={styles.safeArea}>
      {backdrop}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboard}
      >
        <View style={[styles.content, !backdrop && styles.plain, contentStyle]}>{children}</View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  keyboard: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  plain: {
    backgroundColor: colors.background,
  },
}));
