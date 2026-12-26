import { Text } from '@/components/ui/Text';
import type { ReactNode } from 'react';
import {
  Modal,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { LiquidGlassSurface } from '@/components/ui/LiquidGlassSurface';
import { themedStyles } from '@/theme/themed';

interface ModalSheetProps {
  children: ReactNode;
  avoidKeyboard?: boolean;
  closeLabel: string;
  contentStyle?: StyleProp<ViewStyle>;
  onClose: () => void;
  onDismiss?: () => void;
  testID?: string;
  title: string;
  visible: boolean;
}

export function ModalSheet({
  children,
  avoidKeyboard = false,
  closeLabel,
  contentStyle,
  onClose,
  onDismiss,
  testID,
  title,
  visible,
}: ModalSheetProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      onDismiss={onDismiss}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <KeyboardAvoidingView
        enabled={avoidKeyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
        style={styles.backdrop}
      >
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}
          testID={testID}
        >
          <LiquidGlassSurface
            fallbackStyle={styles.headerFallback}
            style={styles.header}
          >
            <Text numberOfLines={1} style={styles.title}>
              {title}
            </Text>
            <Button
              onPress={onClose}
              sound="back"
              style={styles.close}
              testID="modal-sheet-close"
              variant="ghost"
            >
              {closeLabel}
            </Button>
          </LiquidGlassSurface>
          <View style={[styles.content, contentStyle]}>{children}</View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.modalOverlay,
  },
  sheet: {
    flex: 1,
    maxHeight: '82%',
    paddingTop: 10,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  header: {
    minHeight: 58,
    marginHorizontal: 10,
    marginBottom: 6,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 20,
  },
  headerFallback: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelStrong,
  },
  title: {
    flex: 1,
    color: colors.goldText,
    fontSize: 20,
    fontWeight: '800',
  },
  close: {
    minHeight: 44,
    paddingHorizontal: 12,
  },
  content: {
    flex: 1,
    minHeight: 0,
  },
}));
