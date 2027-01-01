import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MenuAvatar } from './MenuAvatar';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';

/** 押すと画面いっぱいに大きく見られるアイコン。どこを押しても閉じる。 */
export function EnlargeableAvatar({ name, uri, size }: { name: string; uri: string; size: number }) {
  const [open, setOpen] = useState(false);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const large = Math.min(width * 0.86, height * 0.7, 420);
  const close = () => setOpen(false);
  return (
    <>
      <Pressable
        accessibilityLabel={t('publicProfile.enlargeAvatar', { name })}
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={({ pressed }) => pressed && styles.pressed}
        testID="enlarge-avatar"
      >
        <MenuAvatar name={name} size={size} uri={uri} />
      </Pressable>
      <Modal
        animationType="fade"
        onRequestClose={close}
        statusBarTranslucent
        supportedOrientations={['portrait', 'landscape']}
        transparent
        visible={open}
      >
        <Pressable accessible={false} onPress={close} style={styles.backdrop} testID="enlarged-avatar">
          <Image
            accessibilityLabel={t('publicProfile.avatar', { name })}
            accessible
            source={{ uri }}
            style={[styles.image, { width: large, height: large }]}
          />
          <Pressable
            accessibilityLabel={t('publicProfile.closeAvatar')}
            accessibilityRole="button"
            onPress={close}
            style={[styles.close, { top: insets.top + 12, left: insets.left + 16 }]}
          >
            <Text style={styles.closeLabel}>×</Text>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

// 写真を見る画面なので、明るいテーマでも背景は黒にする。
const styles = StyleSheet.create({
  pressed: { opacity: 0.8 },
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.88)',
  },
  image: { borderRadius: 24 },
  close: {
    position: 'absolute',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  closeLabel: { color: '#fff', fontSize: 26, lineHeight: 30 },
});
