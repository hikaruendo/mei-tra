import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/context/AuthContext';
import { useSupportAccess } from '@/hooks/useSupportAccess';
import { supportApi } from '@/lib/support-api';

/** Whether the AI chat is on, and whether a conversation has news the player has not opened. */
export function useSupportUpdates() {
  const { user, getAccessToken } = useAuth();
  const { available, known } = useSupportAccess();
  const userId = user?.id;
  const [updated, setUpdated] = useState<{ userId: string; count: number } | null>(null);
  const latestRequest = useRef(0);
  const refresh = useCallback(() => {
    if (!available || !userId) return;
    const request = ++latestRequest.current;
    void getAccessToken()
      .then((token) => (token ? supportApi.updates(token) : null))
      .then((result) => {
        // An older count can arrive after a newer one; only the latest counts.
        if (result && request === latestRequest.current) setUpdated({ userId, count: result.count });
      })
      .catch(() => undefined);
  }, [available, getAccessToken, userId]);
  useFocusEffect(
    useCallback(() => {
      refresh();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') refresh();
      });
      return () => subscription.remove();
    }, [refresh]),
  );
  return { available, known, hasUpdates: available && updated?.userId === userId && updated!.count > 0, refresh };
}
