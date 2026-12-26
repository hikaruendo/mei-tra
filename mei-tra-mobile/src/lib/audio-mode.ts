import { setAudioModeAsync } from 'expo-audio';

/** Follows the silent switch and leaves the music of other apps playing. */
export async function configureAudioMode(): Promise<void> {
  try {
    await setAudioModeAsync({
      interruptionMode: 'mixWithOthers',
      playsInSilentMode: false,
      shouldPlayInBackground: false,
    });
  } catch {
    // Sound is optional and must never interrupt the app.
  }
}
