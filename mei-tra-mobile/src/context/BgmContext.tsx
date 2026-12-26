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
import { isTeamAtReach } from '@/lib/reach';

/** The match moves a little faster while a team is one point from victory. */
const REACH_TEMPO = 1.08;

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
  const wanted = useRef<{ track: BgmTrack | null; tempo: number }>({ track: null, tempo: 1 });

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
    showingResult: Boolean(gameResult),
  });
  const reach = game
    ? isTeamAtReach(game.teamScores, game.pointsToWin, 0) || isTeamAtReach(game.teamScores, game.pointsToWin, 1)
    : false;
  const tempo = track === 'match' && reach ? REACH_TEMPO : 1;
  const signedOut = !authLoading && !user;
  const audible = choice ?? (choice === null && signedOut);
  useEffect(() => {
    wanted.current = { track: audible ? track : null, tempo };
    if (!inBackground.current) void player.play(wanted.current.track, tempo);
  }, [audible, player, tempo, track]);

  useEffect(() => {
    // iOS reports 'inactive' for passing overlays such as Control Center; music goes on under them.
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        inBackground.current = true;
        player.stop();
      } else if (next === 'active') {
        inBackground.current = false;
        // Also restarts music that the system paused, such as for a call.
        void player.play(wanted.current.track, wanted.current.tempo);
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
