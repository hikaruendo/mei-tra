import { Text } from '@/components/ui/Text';
import {
  type PropsWithChildren,
  type ReactNode,
  useEffect,
  useRef,
} from 'react';
import { Pressable, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { GradientFill } from '@/components/menu/GradientFill';
import { MenuScaffold } from '@/components/menu/MenuScaffold';
import { HeadingRule } from '@/components/menu/Ornaments';
import { colors } from '@/theme/colors';
import { palette } from '@/theme/palette';

interface SettingsScaffoldProps extends PropsWithChildren {
  title: string;
  onBack: () => void;
  scrollResetKey?: number;
  header?: ReactNode;
}

interface SettingsCardProps extends PropsWithChildren {
  title?: string;
  description?: string;
  action?: ReactNode;
}

interface SettingsLinkRowProps {
  label: string;
  description?: string;
  onPress: () => void;
}

export function SettingsScaffold({
  children,
  title,
  onBack,
  scrollResetKey,
  header,
}: SettingsScaffoldProps) {
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [title, scrollResetKey]);

  return (
    <MenuScaffold header={header} onBack={onBack} scrollRef={scrollRef} title={title}>
      {children}
    </MenuScaffold>
  );
}

export function SettingsCard({
  children,
  title,
  description,
  action,
}: SettingsCardProps) {
  return (
    <View style={styles.card}>
      {title ? (
        <View style={styles.heading}>
          <HeadingRule />
          <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text>
          <HeadingRule mirrored />
        </View>
      ) : null}
      {description ? <Text style={styles.cardDescription}>{description}</Text> : null}
      {action ? <View style={styles.action}>{action}</View> : null}
      {children}
    </View>
  );
}

export function SettingsLinkRow({
  label,
  description,
  onPress,
}: SettingsLinkRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}
    >
      <GradientFill stops={palette.menu.tile} />
      <Text style={styles.linkLabel}>{label}</Text>
      {description ? (
        <Text style={styles.linkDescription}>{description}</Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: {
    flexShrink: 1,
    color: palette.menu.title,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  cardDescription: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  action: { alignItems: 'center' },
  linkRow: {
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderColor: palette.menu.frame,
    borderRadius: 6,
    overflow: 'hidden',
  },
  linkLabel: {
    color: palette.menu.onTile,
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  linkDescription: {
    color: palette.menu.onTile,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
});
