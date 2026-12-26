import { usePathname } from 'expo-router';
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState } from 'react-native';

import { useGame } from '@/context/GameContext';
import { BgmPlayer } from '@/lib/bgm-player';
import { loadBgmEnabled, storeBgmEnabled } from '@/lib/bgm-storage';
import { bgmTrackFor } from '@/lib/bgm-track';

interface BgmSetting {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

const BgmContext = createContext<BgmSetting | null>(null);

/** Plays the music of the open screen. The setting is kept on the device, like the theme. */
export function BgmProvider({ children }: PropsWithChildren) {
  const pathname = usePathname();
  const { game, gameResult } = useGame();
  const [player] = useState(() => new BgmPlayer());
  // Null until the stored choice arrives, so music that was turned off never starts.
  const [enabled, setEnabledState] = useState<boolean | null>(null);
  const [inBackground, setInBackground] = useState(AppState.currentState === 'background');

  useEffect(() => {
    let active = true;
    void loadBgmEnabled().then((stored) => {
      if (active) setEnabledState((chosen) => chosen ?? stored);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    // iOS reports 'inactive' for passing overlays such as Control Center; music goes on under them.
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        player.stop();
        setInBackground(true);
      } else if (next === 'active') {
        setInBackground(false);
      }
    });
    return () => subscription.remove();
  }, [player]);

  useEffect(() => () => player.release(), [player]);

  const track = bgmTrackFor(pathname, {
    playing: Boolean(game?.gamePhase && game.gamePhase !== 'waiting'),
    showingResult: Boolean(gameResult),
  });
  useEffect(() => {
    if (inBackground) return;
    void player.play(enabled ? track : null);
  }, [enabled, inBackground, player, track]);

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    void storeBgmEnabled(next);
  }, []);
  const value = useMemo(() => ({ enabled: enabled ?? true, setEnabled }), [enabled, setEnabled]);

  return <BgmContext.Provider value={value}>{children}</BgmContext.Provider>;
}

export function useBgmSetting() {
  const setting = useContext(BgmContext);
  if (!setting) throw new Error('useBgmSetting must be used inside BgmProvider');
  return setting;
}
