import { useAudioPlayer, type AudioPlayer } from 'expo-audio';
import { type PropsWithChildren, useCallback, useEffect } from 'react';

import { useAuth } from '@/context/AuthContext';
import { ButtonSoundContext, type ButtonSound } from '@/hooks/useButtonSound';
import { configureAudioMode } from '@/lib/audio-mode';

const FORWARD = require('../../assets/sounds/buttons/forward.mp3');
const BACK = require('../../assets/sounds/buttons/back.mp3');
/** Heard many times a session, so they stay under the card sounds. */
const VOLUME = 0.4;

const replay = async (player: AudioPlayer) => {
  try {
    player.volume = VOLUME;
    await player.seekTo(0);
    player.play();
  } catch {
    // The sounds are optional feedback and must never keep a button from working.
  }
};

/** Holds the players above the screens, so a sound is not cut off when its button leaves the screen. */
export function ButtonSoundProvider({ children }: PropsWithChildren) {
  const { user, loading } = useAuth();
  // Silent until the setting is known, so players who turned the sound off never hear it.
  const enabled = user ? user.profile?.sound === true : !loading;
  const forward = useAudioPlayer(FORWARD);
  const back = useAudioPlayer(BACK);
  // The music sets this too, but not when it is off.
  useEffect(() => { void configureAudioMode(); }, []);
  const play = useCallback((sound: ButtonSound) => {
    if (enabled) void replay(sound === 'forward' ? forward : back);
  }, [back, enabled, forward]);
  return <ButtonSoundContext.Provider value={play}>{children}</ButtonSoundContext.Provider>;
}
