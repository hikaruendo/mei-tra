import { Text } from '@/components/ui/Text';
import {
  type PropsWithChildren,
  type ReactNode,
  useEffect,
  useRef,
} from 'react';
import { Pressable, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { MenuScaffold } from '@/components/menu/MenuScaffold';
import { useButtonSound } from '@/hooks/useButtonSound';
import { themedStyles } from '@/theme/themed';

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
  accessibilityLabel?: string;
  badge?: ReactNode;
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
  const styles = useStyles();
  return (
    <View style={styles.card}>
      {title ? (
        <View style={styles.heading}>
          <View style={styles.mark} />
          <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text>
          <View style={styles.rule} />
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
  accessibilityLabel,
  badge,
}: SettingsLinkRowProps) {
  const styles = useStyles();
  const playSound = useButtonSound();
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={() => { playSound('forward'); onPress(); }}
      style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}
    >
      <View style={styles.linkCopy}>
        <Text style={styles.linkLabel}>{label}</Text>
        {description ? (
          <Text style={styles.linkDescription}>{description}</Text>
        ) : null}
      </View>
      {badge}
      <Text
        accessibilityElementsHidden
        aria-hidden
        importantForAccessibility="no"
        style={styles.chevron}
      >
        ›
      </Text>
    </Pressable>
  );
}

const useStyles = themedStyles(({ colors, palette }) => StyleSheet.create({
  card: { gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // The lozenge from the back of the cards.
  mark: {
    width: 9,
    height: 9,
    borderWidth: 1.5,
    borderColor: palette.accent.base,
    transform: [{ rotate: '45deg' }],
  },
  rule: { flex: 1, height: 1, backgroundColor: palette.border.hairline },
  cardTitle: {
    flexShrink: 1,
    color: palette.accent.strong,
    fontSize: 18,
    fontWeight: '800',
  },
  cardDescription: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  action: { alignItems: 'center' },
  linkRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    borderRadius: 12,
    backgroundColor: palette.surface.raised2,
  },
  linkCopy: { flex: 1, gap: 3 },
  linkLabel: { color: palette.text.primary, fontSize: 16, fontWeight: '700' },
  linkDescription: { color: palette.text.secondary, fontSize: 13, lineHeight: 18 },
  chevron: { color: palette.accent.text, fontSize: 28, lineHeight: 28 },
  pressed: {
    opacity: 0.72,
  },
}));
