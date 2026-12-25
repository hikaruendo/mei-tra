import { useState } from 'react';
import { Linking, StyleSheet } from 'react-native';

import { SettingsLinkRow } from './SettingsScaffold';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { config } from '@/lib/config';
import { themedStyles } from '@/theme/themed';

/** Opens the operating company's website. */
export function CompanyLink() {
  const styles = useStyles();
  const [error, setError] = useState(false);

  const open = async () => {
    setError(false);
    try {
      await Linking.openURL(config.supportUrl);
    } catch {
      setError(true);
    }
  };

  return (
    <>
      <SettingsLinkRow
        description={t('settings.openInBrowser')}
        label={t('settings.company')}
        onPress={() => void open()}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t('settings.linkOpenFailed', { label: t('settings.company') })}
        </Text>
      ) : null}
    </>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  error: { color: colors.dangerText, fontSize: 14, lineHeight: 20 },
}));
