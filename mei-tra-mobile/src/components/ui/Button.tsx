import { Text } from '@/components/ui/Text';
import type { PropsWithChildren } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type PressableProps,
  type ViewStyle,
  type TextStyle,
} from 'react-native';

import { useButtonSound, type ButtonSound } from '@/hooks/useButtonSound';
import { themedStyles, useTheme } from '@/theme/themed';
import { useTextScale } from '@/context/FontSizeContext';
import { t } from '@/i18n';

interface ButtonProps
  extends PropsWithChildren,
    Omit<PressableProps, 'children' | 'style'> {
  variant?: 'primary' | 'success' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  style?: ViewStyle;
  labelStyle?: TextStyle;
  /** A second, quieter line under the label. */
  description?: string;
  /** Only for buttons that go on or go back. The others stay silent. */
  sound?: ButtonSound;
}

export function Button({
  children,
  variant = 'primary',
  loading = false,
  disabled,
  style,
  labelStyle,
  description,
  sound,
  onPress,
  ...props
}: ButtonProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  const playSound = useButtonSound();
  const textScale = useTextScale();
  const isBusy = Boolean(loading);
  const isDisabled = Boolean(disabled || isBusy);
  const filledInk = {
    primary: colors.onAccent,
    success: colors.onSuccess,
    danger: colors.onDanger,
    secondary: undefined,
    ghost: undefined,
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: isBusy }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        textScale > 1 && styles.largeTextSpacing,
        styles[variant],
        pressed && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
      onPress={sound && onPress ? (event) => { playSound(sound); onPress(event); } : onPress}
      {...props}
    >
      {loading ? (
        <ActivityIndicator accessibilityLabel={t('a11y.processing')} color={filledInk ?? colors.text} />
      ) : (
        <Text style={[styles.label, filledInk && { color: filledInk }, labelStyle]}>
          {children}
        </Text>
      )}
      {description ? <Text style={[styles.description, filledInk && { color: filledInk }]}>{description}</Text> : null}
    </Pressable>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  base: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    paddingHorizontal: 18,
    borderWidth: 1,
  },
  primary: {
    backgroundColor: colors.gold,
    borderColor: colors.gold,
  },
  largeTextSpacing: {
    paddingVertical: 4,
  },
  success: {
    backgroundColor: colors.success,
    borderColor: colors.success,
  },
  secondary: {
    backgroundColor: colors.panelStrong,
    borderColor: colors.border,
  },
  danger: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  ghost: {
    backgroundColor: 'transparent',
    borderColor: colors.border,
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.4,
  },
  label: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  description: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
}));
