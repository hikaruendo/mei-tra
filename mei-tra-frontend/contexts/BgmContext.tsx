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
const BgmSwitchContext = createContext<() => () => void>(() => () => undefined);

/** Plays the music of the open screen. The setting is kept in the browser, like the theme. */
export function BgmProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, loading } = useAuth();
  const [player] = useState(() => new WebBgmPlayer());
  // Undefined until the browser has been read, null when it has no choice yet.
  const [choice, setChoice] = useState<boolean | null | undefined>(undefined);
  const [table, setTable] = useState<BgmTable>(NO_TABLE);
  // Login prompts and error pages have no header, so music there could not be turned off.
  const [switches, setSwitches] = useState(0);
  const addSwitch = useCallback(() => {
    setSwitches((count) => count + 1);
    return () => setSwitches((count) => count - 1);
  }, []);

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
  const track = audible && switches > 0 ? bgmTrackFor(pathname ?? '/', session, table) : null;
  useEffect(() => player.play(track), [player, track]);

  // Before the browser is read, the switch shows the usual state. After that, it shows what is heard.
  const enabled = choice === undefined || audible;
  const setting = useMemo(() => ({ enabled, setEnabled }), [enabled, setEnabled]);

  return (
    <BgmSettingContext.Provider value={setting}>
      <BgmSwitchContext.Provider value={addSwitch}>
        <BgmTableContext.Provider value={setTable}>{children}</BgmTableContext.Provider>
      </BgmSwitchContext.Provider>
    </BgmSettingContext.Provider>
  );
}

/** For the component that shows the switch. Music plays only while one is on the page. */
export function useBgmSwitch(): BgmSetting {
  const setting = useContext(BgmSettingContext);
  const addSwitch = useContext(BgmSwitchContext);
  useEffect(() => addSwitch(), [addSwitch]);
  if (!setting) throw new Error('useBgmSwitch must be used inside BgmProvider');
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
