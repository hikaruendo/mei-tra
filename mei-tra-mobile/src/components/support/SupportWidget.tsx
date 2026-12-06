import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/context/LocaleContext';
import { useSupportAccess } from '@/hooks/useSupportAccess';
import { t } from '@/i18n';
import { colors } from '@/theme/colors';
import { SupportView } from './SupportView';
import { useChatDismiss } from './useChatDismiss';

export function SupportWidget({
  onOpenChange,
}: {
  onOpenChange?: (open: boolean) => void;
}) {
  const { user } = useAuth();
  const available = useSupportAccess();
  return user && available ? (
    <WidgetSession key={user.id} onOpenChange={onOpenChange} />
  ) : null;
}
function WidgetSession({
  onOpenChange,
}: {
  onOpenChange?: (open: boolean) => void;
}) {
  useLocale();
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => {
        setFocused(false);
        setOpen(false);
      };
    }, []),
  );
  const visible = open && focused;
  useEffect(() => {
    onOpenChange?.(visible);
    return () => onOpenChange?.(false);
  }, [visible, onOpenChange]);
  useChatDismiss(visible, () => setOpen(false));
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('support.launcher')}
        style={styles.launcher}
        onPress={() => {
          setStarted(true);
          setOpen(true);
        }}
      >
        <Text style={styles.launcherText}>{t('support.launcher')}</Text>
      </Pressable>
      {started && (
        <View
          style={[styles.overlay, !visible && styles.hidden]}
          testID="support-chat"
          role="dialog"
          aria-label={t('support.title')}
          accessibilityViewIsModal={visible}
          accessibilityElementsHidden={!visible}
          importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
        >
          <SupportView active={visible} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('settings.back')}
            style={styles.close}
            onPress={() => setOpen(false)}
          >
            <Text style={styles.closeText}>×</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}
const styles = StyleSheet.create({
  launcher: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    borderRadius: 28,
    padding: 16,
    backgroundColor: colors.gold,
    elevation: 5,
  },
  launcherText: { color: colors.onAccent, fontSize: 15, fontWeight: '700' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 20,
    backgroundColor: colors.background,
  },
  hidden: { display: 'none' },
  close: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: colors.text, fontSize: 28 },
});
