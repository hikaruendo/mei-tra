import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { palette } from '@/theme/palette';

/** Tag on a control for a feature that is not built yet. */
export function PlannedBadge() {
  return <Text style={styles.badge}>{t('menu.planned')}</Text>;
}

/** Message in place of the content of a screen that is not built yet. */
export function PlannedNotice({ children }: { children: string }) {
  return (
    <View style={styles.notice}>
      <Text accessibilityRole="header" style={styles.title}>{t('menu.planned')}</Text>
      <Text style={styles.body}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'center',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: palette.menu.planned,
    color: palette.menu.planned,
    fontSize: 11,
    fontWeight: '700',
  },
  notice: {
    gap: 8,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: palette.menu.frameDim,
    borderRadius: 8,
    backgroundColor: palette.menu.plate[1],
  },
  title: { color: palette.menu.title, fontSize: 18, fontWeight: '800' },
  body: { color: palette.text.primary, fontSize: 14, lineHeight: 21, textAlign: 'center' },
});
