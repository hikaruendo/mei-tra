import { StyleSheet, View } from 'react-native';

import { SettingsCard } from '@/components/settings/SettingsScaffold';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

const TOPICS = ['summary', 'hints', 'controls', 'wrongSuit', 'negri', 'fourJack', 'joker', 'chombo', 'open'] as const;
const MODES = [
  { mode: 'normal', label: 'rooms.createNormal' },
  { mode: 'pro', label: 'rooms.createPro' },
] as const;

/** What changes between the two modes a room can be created in, topic by topic. */
export function ModeDifference() {
  const styles = useStyles();
  return (
    <SettingsCard description={t('menu.modeDifference.intro')} title={t('menu.modeDifference.title')}>
      {TOPICS.map((topic) => (
        <View key={topic} style={styles.topic}>
          <Text accessibilityRole="header" style={styles.topicTitle}>
            {t(`menu.modeDifference.${topic}.title`)}
          </Text>
          {MODES.map(({ mode, label }) => (
            <View accessible key={mode} style={[styles.mode, styles[mode]]}>
              <Text style={[styles.modeName, styles[`${mode}Name`]]}>{t(label)}</Text>
              <Text style={styles.body}>{t(`menu.modeDifference.${topic}.${mode}`)}</Text>
            </View>
          ))}
        </View>
      ))}
    </SettingsCard>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
  topic: { gap: 8, paddingTop: 14, borderTopWidth: 1, borderTopColor: palette.border.hairline },
  topicTitle: { color: palette.text.primary, fontSize: 16, fontWeight: '800' },
  mode: { gap: 6, padding: 12, borderRadius: 6 },
  normal: { backgroundColor: palette.status.successSubtle },
  pro: { backgroundColor: palette.accent.subtle },
  modeName: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, overflow: 'hidden', fontSize: 13, fontWeight: '800' },
  normalName: { color: palette.text.onSuccess, backgroundColor: palette.status.success },
  proName: { color: palette.text.onAccent, backgroundColor: palette.accent.base },
  body: { color: palette.text.primary, fontSize: 15, lineHeight: 23 },
}));
