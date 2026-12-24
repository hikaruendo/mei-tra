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

import { GradientFill } from '@/components/menu/GradientFill';
import { useOnMenuSurface } from '@/components/menu/MenuSurfaceContext';
import { colors } from '@/theme/colors';
import { palette } from '@/theme/palette';
import { useTextScale } from '@/context/FontSizeContext';
import { t } from '@/i18n';

interface ButtonProps
  extends PropsWithChildren,
    Omit<PressableProps, 'children' | 'style'> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  style?: ViewStyle;
  labelStyle?: TextStyle;
}

export function Button({
  children,
  variant = 'primary',
  loading = false,
  disabled,
  style,
  labelStyle,
  ...props
}: ButtonProps) {
  const textScale = useTextScale();
  const onMenu = useOnMenuSurface();
  const menuFill = !onMenu || variant === 'danger' || style?.backgroundColor
    ? null
    : variant === 'primary' ? palette.menu.cta : palette.menu.tile;
  const isBusy = Boolean(loading);
  const isDisabled = Boolean(disabled || isBusy);
  const activityColor = variant === 'primary' && !menuFill ? colors.cardText : colors.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: isBusy }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        textScale > 1 && styles.largeTextSpacing,
        styles[variant],
        menuFill && styles.onMenu,
        menuFill && variant === 'primary' && styles.menuPrimary,
        pressed && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
      {...props}
    >
      {menuFill ? <GradientFill stops={menuFill} /> : null}
      {loading ? (
        <ActivityIndicator accessibilityLabel={t('a11y.processing')} color={activityColor} />
      ) : (
        <Text style={[styles.label, variant === 'primary' && styles.primaryLabel, menuFill && styles.menuLabel, labelStyle]}>
          {children}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  primaryLabel: {
    color: colors.cardText,
  },
  onMenu: {
    borderRadius: 6,
    borderWidth: 2,
    borderColor: palette.menu.frame,
    overflow: 'hidden',
  },
  menuPrimary: {
    borderColor: palette.menu.ctaEdge,
  },
  menuLabel: {
    color: palette.menu.onCta,
  },
});
