import { Text } from '@/components/ui/Text';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useAuth } from '@/context/AuthContext';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';
export function GameLogNotice() {
  const styles = useStyles();
  const { user } = useAuth();
  const userId = user?.id;
  const router = useRouter();
  const [shownFor, setShownFor] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (userId)
      void AsyncStorage.getItem(`game-log-notice:${userId}`)
        .then((v) => {
          if (!cancelled && v !== 'seen') setShownFor(userId!);
        })
        .catch(() => {
          if (!cancelled) setShownFor(userId!);
        });
    return () => {
      cancelled = true;
    };
  }, [userId]);
  if (!user || shownFor !== user.id) return null;
  const dismiss = () => {
    setShownFor(null);
    void AsyncStorage.setItem(`game-log-notice:${user.id}`, 'seen').catch(
      () => undefined,
    );
  };
  return (
    <View style={styles.notice}>
      <Text style={styles.text}>{t('gameArchive.notice')}</Text>
      <View style={styles.actions}>
        <Pressable
          onPress={() => {
            dismiss();
            router.push('/settings/account');
          }}
          accessibilityRole="link"
        >
          <Text style={styles.link}>{t('gameArchive.settings')}</Text>
        </Pressable>
        <Pressable onPress={dismiss} accessibilityRole="button">
          <Text style={styles.link}>{t('gameArchive.dismiss')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  notice: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 14,
    gap: 10,
  },
  text: { color: colors.text, fontSize: 14, lineHeight: 22 },
  actions: { flexDirection: 'row', gap: 24 },
  link: {
    color: colors.goldText,
    fontSize: 14,
    fontWeight: '600',
    paddingVertical: 8,
  },
}));
