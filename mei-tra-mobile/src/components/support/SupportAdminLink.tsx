import { Text } from '@/components/ui/Text';
import { useState } from 'react';
import { Linking, StyleSheet } from 'react-native';

import { SettingsLinkRow } from '@/components/settings/SettingsScaffold';
import { useLocale } from '@/context/LocaleContext';
import { useSupportAccess } from '@/hooks/useSupportAccess';
import { t } from '@/i18n';
import { config } from '@/lib/config';
import { themedStyles } from '@/theme/themed';

export function SupportAdminLink() {
  const styles = useStyles();
  const { operator } = useSupportAccess();
  const { locale } = useLocale();
  const [error, setError] = useState(false);

  if (!operator) return null;

  const open = async () => {
    setError(false);
    try {
      await Linking.openURL(`${config.publicWebBaseUrl}/${locale}/auth/login?next=%2Fsupport%2Fadmin`);
    } catch {
      setError(true);
    }
  };

  return (
    <>
      <SettingsLinkRow
        description={t('settings.openInBrowser')}
        label={t('support.operator')}
        onPress={() => void open()}
      />
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {t('settings.linkOpenFailed', { label: t('support.operator') })}
        </Text>
      )}
    </>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  error: { color: colors.dangerText, fontSize: 14, lineHeight: 20 },
}));
