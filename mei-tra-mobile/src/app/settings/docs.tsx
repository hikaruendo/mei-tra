import { Text } from '@/components/ui/Text';
import { useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';

import {
  SettingsCard,
  SettingsScaffold,
} from '@/components/settings/SettingsScaffold';
import { useLocale } from '@/context/LocaleContext';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

const sectionKeys = [
  'overview',
  'cards',
  'bid',
  'bidOrder',
  'jack',
  'play',
  'broken',
  'scoring',
  'chombo',
  'strategy',
  'reference',
] as const;

export default function DocsScreen() {
  const styles = useStyles();
  const router = useRouter();
  useLocale();

  return (
    <SettingsScaffold
      onBack={() => router.canGoBack() ? router.back() : router.replace('/rules')}
      title={t('rules.title')}
    >
      <SettingsCard description={t('rules.intro')} title={t('rules.title')} />
      {sectionKeys.map((section) => (
        <SettingsCard key={section} title={t(`rules.${section}Title`)}>
          <Text style={styles.body}>{t(`rules.${section}Body`)}</Text>
        </SettingsCard>
      ))}
    </SettingsScaffold>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  body: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 24,
  },
}));
