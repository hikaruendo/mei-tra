import { useAudioPlayer, type AudioPlayer } from 'expo-audio';
import { useCallback, useEffect } from 'react';

import { useAuth } from '@/context/AuthContext';
import { configureAudioMode } from '@/lib/audio-mode';

const PULL = require('../../assets/sounds/start/pull.mp3');
const OPEN = require('../../assets/sounds/start/open.mp3');

const replay = async (player: AudioPlayer, volume: number) => {
  try {
    player.volume = volume;
    await player.seekTo(0);
    player.play();
  } catch {
    // The sounds are optional feedback and must never keep the player from starting.
  }
};

/** The cord running and the clappers of the home's tassel, under the sound effects setting. */
export function useStartSounds() {
  const { user } = useAuth();
  const enabled = user?.profile?.sound !== false;
  const pull = useAudioPlayer(PULL);
  const open = useAudioPlayer(OPEN);
  // The music sets this too, but not when it is off.
  useEffect(() => { void configureAudioMode(); }, []);
  const playPull = useCallback(() => { if (enabled) void replay(pull, 0.4); }, [enabled, pull]);
  const playOpen = useCallback(() => { if (enabled) void replay(open, 0.45); }, [enabled, open]);
  return { playPull, playOpen };
}
