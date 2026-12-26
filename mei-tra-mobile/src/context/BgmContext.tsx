import { usePathname } from 'expo-router';
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/context/AuthContext';
import { useGame } from '@/context/GameContext';
import { BgmPlayer } from '@/lib/bgm-player';
import { loadBgmEnabled, storeBgmEnabled } from '@/lib/bgm-storage';
import { bgmTrackFor, type BgmTrack } from '@/lib/bgm-track';
import { pointsLeftAtReach } from '@/lib/reach';

interface BgmSetting {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

const BgmContext = createContext<BgmSetting | null>(null);

/** Plays the music of the open screen. The setting is kept on the device, like the theme. */
export function BgmProvider({ children }: PropsWithChildren) {
  const pathname = usePathname();
  const { user, loading: authLoading } = useAuth();
  const { game, gameResult } = useGame();
  const [player] = useState(() => new BgmPlayer());
  // Undefined until the device has been read, null when it has no choice yet.
  const [choice, setChoice] = useState<boolean | null | undefined>(undefined);
  const inBackground = useRef(AppState.currentState === 'background');
  const wanted = useRef<BgmTrack | null>(null);

  useEffect(() => {
    let active = true;
    void loadBgmEnabled().then((stored) => {
      if (active) setChoice((chosen) => chosen ?? stored);
    });
    return () => {
      active = false;
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    setChoice(next);
    void storeBgmEnabled(next);
  }, []);

  // Players who had turned the game's sound off before music existed start without it.
  const profile = user?.profile;
  useEffect(() => {
    if (choice === null && profile) setEnabled(profile.sound !== false);
  }, [choice, profile, setEnabled]);

  const track = bgmTrackFor(pathname, {
    playing: Boolean(game?.gamePhase && game.gamePhase !== 'waiting'),
    settling: game?.gamePhase === 'round-end' || Boolean(game?.roundSettlement),
    reach: game !== null && ([0, 1] as const).some((team) => pointsLeftAtReach(game.teamScores, game.pointsToWin, team) !== null),
    showingResult: Boolean(gameResult),
  });
  const signedOut = !authLoading && !user;
  const audible = choice ?? (choice === null && signedOut);
  useEffect(() => {
    wanted.current = audible ? track : null;
    if (!inBackground.current) void player.play(wanted.current);
  }, [audible, player, track]);

  useEffect(() => {
    // iOS reports 'inactive' for passing overlays such as Control Center; music goes on under them.
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        inBackground.current = true;
        player.stop();
      } else if (next === 'active') {
        inBackground.current = false;
        // Also restarts music that the system paused, such as for a call.
        void player.play(wanted.current);
      }
    });
    return () => subscription.remove();
  }, [player]);

  useEffect(() => () => player.release(), [player]);

  const value = useMemo(() => ({ enabled: choice ?? true, setEnabled }), [choice, setEnabled]);

  return <BgmContext.Provider value={value}>{children}</BgmContext.Provider>;
}

export function useBgmSetting() {
  const setting = useContext(BgmContext);
  if (!setting) throw new Error('useBgmSetting must be used inside BgmProvider');
  return setting;
}
