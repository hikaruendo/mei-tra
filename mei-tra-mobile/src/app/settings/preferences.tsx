import { Text } from '@/components/ui/Text';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import {
  SettingsCard,
  SettingsScaffold,
} from '@/components/settings/SettingsScaffold';
import { Screen } from '@/components/ui/Screen';
import { CardDesignSettings } from '@/components/settings/CardDesignSettings';
import { DefaultVictoryPointsSettings } from '@/components/settings/DefaultVictoryPointsSettings';
import { FontSizeSettings } from '@/components/settings/FontSizeSettings';
import { LanguageSettings } from '@/components/settings/LanguageSettings';
import { HandSortSettings } from '@/components/settings/HandSortSettings';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/context/LocaleContext';
import { t } from '@/i18n';
import { updateProfile } from '@/lib/profile-api';
import { colors } from '@/theme/colors';

export default function PreferencesSettingsScreen() {
  const { locale } = useLocale();
  const router = useRouter();
  const { user, loading, getAccessToken, refreshProfile } = useAuth();
  const [savingAnimation, setSavingAnimation] = useState(false);
  const [savingSound, setSavingSound] = useState(false);
  const [animationOverride, setAnimationOverride] = useState<boolean | null>(
    null,
  );
  const [soundOverride, setSoundOverride] = useState<boolean | null>(null);
  const [settingError, setSettingError] = useState<string | null>(null);

  if (!loading && !user) {
    return <Redirect href="/sign-in" />;
  }

  if (loading || !user) {
    return (
      <Screen contentStyle={styles.center}>
        <Text style={styles.loading}>{t('rooms.loadingAccount')}</Text>
      </Screen>
    );
  }

  const startPlayerAnimation =
    animationOverride ?? user.profile?.startPlayerAnimation ?? true;
  const soundEffects = soundOverride ?? user.profile?.sound ?? true;

  const handleToggleAnimation = async (next: boolean) => {
    setSavingAnimation(true);
    setSettingError(null);
    setAnimationOverride(next);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error(t('settings.authExpired'));
      await updateProfile(user.id, token, {
        preferences: { startPlayerAnimation: next },
      });
      await refreshProfile();
      setAnimationOverride(null);
    } catch (error) {
      setAnimationOverride(null);
      setSettingError(
        error instanceof Error
          ? error.message
          : t('settings.settingUpdateFailed'),
      );
    } finally {
      setSavingAnimation(false);
    }
  };

  const handleToggleSound = async (next: boolean) => {
    setSavingSound(true);
    setSettingError(null);
    setSoundOverride(next);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error(t('settings.authExpired'));
      await updateProfile(user.id, token, {
        preferences: { sound: next },
      });
      await refreshProfile();
      setSoundOverride(null);
    } catch (error) {
      setSoundOverride(null);
      setSettingError(
        error instanceof Error
          ? error.message
          : t('settings.settingUpdateFailed'),
      );
    } finally {
      setSavingSound(false);
    }
  };

  return (
    <SettingsScaffold
      key={locale}
      onBack={() => router.replace('/settings')}
      title={t('settings.preferences')}
    >
      <LanguageSettings />
      <DefaultVictoryPointsSettings />
      <FontSizeSettings />
      <CardDesignSettings />
      <HandSortSettings />
      <SettingsCard title={t('settings.effectsAndSound')}>
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>{t('settings.jankenToggle')}</Text>
          <Switch
            accessibilityLabel={t('settings.jankenToggle')}
            disabled={savingAnimation}
            onValueChange={(value) => void handleToggleAnimation(value)}
            value={startPlayerAnimation}
          />
        </View>
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>{t('settings.soundEffects')}</Text>
          <Switch
            accessibilityLabel={t('settings.soundEffects')}
            disabled={savingSound}
            onValueChange={(value) => void handleToggleSound(value)}
            value={soundEffects}
          />
        </View>
        {settingError ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {settingError}
          </Text>
        ) : null}
      </SettingsCard>

    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loading: {
    color: colors.textMuted,
    fontSize: 16,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  settingLabel: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
  },
  error: {
    color: colors.dangerText,
    fontSize: 14,
    lineHeight: 20,
  },
});
