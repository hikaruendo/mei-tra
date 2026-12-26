import AsyncStorage from '@react-native-async-storage/async-storage';

const BGM_KEY = 'meitra.bgm';

/** Null when this device has no choice yet. */
export async function loadBgmEnabled(): Promise<boolean | null> {
  try {
    const stored = await AsyncStorage.getItem(BGM_KEY);
    return stored === null ? null : stored !== 'off';
  } catch (error) {
    console.warn('[BGM] Failed to read the setting:', error);
    return null;
  }
}

export async function storeBgmEnabled(enabled: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(BGM_KEY, enabled ? 'on' : 'off');
  } catch (error) {
    console.warn('[BGM] Failed to save the setting:', error);
  }
}
