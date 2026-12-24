import { Text } from '@/components/ui/Text';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/context/LocaleContext';
import { useSupportAccess } from '@/hooks/useSupportAccess';
import { supportApi } from '@/lib/support-api';
import { t } from '@/i18n';
import { colors } from '@/theme/colors';
import { SupportView } from './SupportView';
import { useChatDismiss } from './useChatDismiss';

interface SupportWidgetProps {
  onOpenChange?: (open: boolean) => void;
  /** Moves the button clear of a bar at the bottom of the screen. */
  launcherStyle?: ViewStyle;
}

export function SupportWidget({ onOpenChange, launcherStyle }: SupportWidgetProps) {
  const { user } = useAuth();
  const { available } = useSupportAccess();
  return user && available ? (
    <WidgetSession key={user.id} launcherStyle={launcherStyle} onOpenChange={onOpenChange} />
  ) : null;
}
function WidgetSession({ onOpenChange, launcherStyle }: SupportWidgetProps) {
  useLocale();
  const { getAccessToken } = useAuth();
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const [updates, setUpdates] = useState(0);
  const latestRequest = useRef(0);
  const refreshUpdates = useCallback(() => {
    const request = ++latestRequest.current;
    void getAccessToken()
      .then((token) => (token ? supportApi.updates(token) : null))
      .then((result) => {
        // An older count can arrive after a newer one; only the latest counts.
        if (result && request === latestRequest.current)
          setUpdates(result.count);
      })
      .catch(() => undefined);
  }, [getAccessToken]);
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
    if (!focused || open) return;
    refreshUpdates();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshUpdates();
    });
    return () => subscription.remove();
  }, [focused, open, refreshUpdates]);
  useEffect(() => {
    onOpenChange?.(visible);
    return () => onOpenChange?.(false);
  }, [visible, onOpenChange]);
  useChatDismiss(visible, () => setOpen(false));
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          updates > 0
            ? `${t('support.launcher')}: ${t('support.statusUpdated')}`
            : t('support.launcher')
        }
        style={[styles.launcher, launcherStyle]}
        onPress={() => {
          setStarted(true);
          setOpen(true);
        }}
      >
        <Text style={styles.launcherText}>{t('support.launcher')}</Text>
        {updates > 0 && (
          <View style={styles.updateDot} testID="support-update-dot" />
        )}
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
          <SupportView
            active={visible}
            onClose={() => setOpen(false)}
            hasUpdates={updates > 0}
            onUpdateSeen={refreshUpdates}
          />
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
  updateDot: {
    position: 'absolute',
    top: 2,
    right: 6,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.updateDot,
    borderWidth: 2,
    borderColor: colors.background,
  },
  launcherText: { color: colors.onAccent, fontSize: 15, fontWeight: '700' },
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
    backgroundColor: colors.background,
  },
  hidden: { display: 'none' },
});
