import { Text } from '@/components/ui/Text';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet } from 'react-native';

import { SettingsLinkRow } from '@/components/settings/SettingsScaffold';
import { useSupportUpdates } from '@/hooks/useSupportUpdates';
import { t } from '@/i18n';
import { config } from '@/lib/config';
import { colors } from '@/theme/colors';
import { UpdateDot } from './UpdateDot';

/** Always offers a way to reach us: the chat, or the company's site while the chat is off. */
export function SupportLink() {
  const router = useRouter();
  const { available, hasUpdates } = useSupportUpdates();
  const [error, setError] = useState(false);

  const open = async () => {
    setError(false);
    if (available) {
      router.push('/settings/support');
      return;
    }
    try {
      await Linking.openURL(config.supportUrl);
    } catch {
      setError(true);
    }
  };

  return (
    <>
      <SettingsLinkRow
        description={available ? t('settings.contactHint') : t('settings.openInBrowser')}
        accessibilityLabel={hasUpdates ? `${t('support.launcher')}: ${t('support.statusUpdated')}` : undefined}
        badge={hasUpdates ? <UpdateDot /> : null}
        label={t('support.launcher')}
        onPress={() => void open()}
      />
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {t('settings.linkOpenFailed', { label: t('support.launcher') })}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.dangerText, fontSize: 14, lineHeight: 20 },
});
