import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlayerTitleKey, PlayerTitlesDto } from '@meitra/contracts/titles';
import { loadPlayerTitles } from '@meitra/api-client/player-titles';
import { ProfileApiError } from '@meitra/api-client/profile';
import { useAuth } from '@/context/AuthContext';
import { useGame } from '@/context/GameContext';
import { playerTitlesApi } from '@/lib/player-titles-api';
import { bumpProfileRevision } from '@/lib/profile-revisions';

/**
 * The signed-in player's own titles. Pass null to load nothing, and a new
 * value to load them again. `titles` stays null for guests and while the
 * server has titles switched off.
 */
export function usePlayerTitles(loadKey: string | null) {
  const { user, getAccessToken } = useAuth();
  const { announceProfileUpdate } = useGame();
  const userId = user && !user.isAnonymous ? user.id : null;
  const key = userId && loadKey !== null ? `${userId}:${loadKey}` : null;
  const [state, setState] = useState<{ key: string | null; titles: PlayerTitlesDto | null; failed: boolean }>({ key: null, titles: null, failed: false });
  const [saving, setSaving] = useState(false);
  const [wearFailed, setWearFailed] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!key) return;
    setWearFailed(false);
    return loadPlayerTitles({
      client: playerTitlesApi,
      getAccessToken,
      onLoaded: (titles) => setState({ key, titles, failed: false }),
      onFailed: (error) => setState({
        key,
        titles: null,
        failed: !(error instanceof ProfileApiError && error.status === 404),
      }),
    });
  }, [key, getAccessToken]);

  const wear = useCallback(async (title: PlayerTitleKey | null) => {
    if (!userId || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setWearFailed(false);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required');
      await playerTitlesApi.wear(title, token);
      setState((current) => current.titles
        ? { ...current, titles: { ...current.titles, worn: title } }
        : current);
      // 自分の席は、通信が切れていて知らせが戻らないときも読み直す。
      bumpProfileRevision(userId);
      announceProfileUpdate();
    } catch {
      setWearFailed(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [announceProfileUpdate, getAccessToken, userId]);

  const markSeen = useCallback(async (titles: PlayerTitleKey[]) => {
    try {
      const token = await getAccessToken();
      if (token) await playerTitlesApi.markSeen(titles, token);
    } catch {
      // 知らせ済みにできなければ、次の対局の終わりにもう一度知らせる。
    }
  }, [getAccessToken]);

  const loaded = key !== null && state.key === key;
  return {
    titles: loaded ? state.titles : null,
    loading: key !== null && !loaded,
    failed: loaded && state.failed,
    saving,
    wearFailed,
    wear,
    markSeen,
  };
}

export type PlayerTitlesState = ReturnType<typeof usePlayerTitles>;
