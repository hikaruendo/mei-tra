import AsyncStorage from '@react-native-async-storage/async-storage';

const BGM_KEY = 'meitra.bgm';

export async function loadBgmEnabled(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(BGM_KEY)) !== 'off';
  } catch (error) {
    console.warn('[BGM] Failed to read the setting:', error);
    return true;
  }
}

export async function storeBgmEnabled(enabled: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(BGM_KEY, enabled ? 'on' : 'off');
  } catch (error) {
    console.warn('[BGM] Failed to save the setting:', error);
  }
}
