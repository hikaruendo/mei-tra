'use client';

import { usePathname } from 'next/navigation';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useAuth } from '@/hooks/useAuth';
import { WebBgmPlayer } from '@/lib/bgm-player';
import { loadBgmEnabled, storeBgmEnabled } from '@/lib/bgm-storage';
import { bgmTrackFor, NO_TABLE, type BgmTable } from '@/lib/bgm-track';

interface BgmSetting {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

const BgmSettingContext = createContext<BgmSetting | null>(null);
const BgmTableContext = createContext<(table: BgmTable) => void>(() => undefined);

/** Plays the music of the open screen. The setting is kept in the browser, like the theme. */
export function BgmProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, loading } = useAuth();
  const [player] = useState(() => new WebBgmPlayer());
  // Undefined until the browser has been read, null when it has no choice yet.
  const [choice, setChoice] = useState<boolean | null | undefined>(undefined);
  const [table, setTable] = useState<BgmTable>(NO_TABLE);

  useEffect(() => setChoice(loadBgmEnabled()), []);
  useEffect(() => player.attach(), [player]);

  const choose = useCallback((next: boolean) => {
    setChoice(next);
    storeBgmEnabled(next);
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    if (next) player.unlock();
    choose(next);
  }, [choose, player]);

  // Players who had turned the game's sound off before music existed start without it.
  const profile = user?.profile;
  useEffect(() => {
    if (choice === null && profile) choose(profile.preferences?.sound !== false);
  }, [choice, choose, profile]);

  const session = loading ? 'loading' : user ? 'signed-in' : 'signed-out';
  const audible = choice ?? (choice === null && session === 'signed-out');
  const track = audible ? bgmTrackFor(pathname ?? '/', session, table) : null;
  useEffect(() => player.play(track), [player, track]);

  const setting = useMemo(() => ({ enabled: choice ?? true, setEnabled }), [choice, setEnabled]);

  return (
    <BgmSettingContext.Provider value={setting}>
      <BgmTableContext.Provider value={setTable}>{children}</BgmTableContext.Provider>
    </BgmSettingContext.Provider>
  );
}

export function useBgmSetting(): BgmSetting {
  const setting = useContext(BgmSettingContext);
  if (!setting) throw new Error('useBgmSetting must be used inside BgmProvider');
  return setting;
}

/** Tells the music what the table is doing while the calling page is open. */
export function useBgmTable({ playing, settling, reach, showingResult }: BgmTable): void {
  const setTable = useContext(BgmTableContext);
  useEffect(() => {
    setTable({ playing, settling, reach, showingResult });
  }, [playing, reach, setTable, settling, showingResult]);
  useEffect(() => () => setTable(NO_TABLE), [setTable]);
}
