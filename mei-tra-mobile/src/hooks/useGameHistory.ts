import type {
  GameHistoryReplayViewContract,
  GameHistorySummaryContract,
} from '@meitra/contracts/game-history';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/context/AuthContext';
import {
  fetchGameHistoryReplay,
  fetchGameHistorySummary,
} from '@/lib/game-history-api';
import { t } from '@/i18n';

interface UseGameHistoryResult {
  replay: GameHistoryReplayViewContract | null;
  summary: GameHistorySummaryContract | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useGameHistory(
  roomId: string | null,
  enabled = true,
  matchId?: string,
): UseGameHistoryResult {
  const { getAccessToken } = useAuth();
  const [replay, setReplay] =
    useState<GameHistoryReplayViewContract | null>(null);
  const [summary, setSummary] =
    useState<GameHistorySummaryContract | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const latestRequestRef = useRef(0);

  const load = useCallback(async () => {
    const request = ++latestRequestRef.current;
    const isLatest = () => request === latestRequestRef.current;
    if (!roomId || !enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      const query = matchId ? { matchId } : undefined;
      const [replayData, summaryData] = await Promise.all([
        fetchGameHistoryReplay(roomId, token, query),
        fetchGameHistorySummary(roomId, token, query),
      ]);
      if (!isLatest()) return;
      setReplay(replayData);
      setSummary(summaryData);
    } catch (err) {
      if (!isLatest()) return;
      setError(
        err instanceof Error ? err.message : t('history.fetchFailed'),
      );
    } finally {
      if (isLatest()) setLoading(false);
    }
  }, [roomId, enabled, matchId, getAccessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  return { replay, summary, loading, error, refresh: load };
}
