import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { SupportCapabilities } from '@meitra/contracts/support';
import { useAuth } from '@/context/AuthContext';
import { supportApi } from '@/lib/support-api';

interface SupportAccess extends SupportCapabilities {
  /** Whether the server has answered for this account. */
  known: boolean;
}

const UNKNOWN: SupportAccess = { available: false, operator: false, known: false };

export function useSupportAccess(): SupportAccess {
  const { user, getAccessToken } = useAuth();
  const userId = user?.id;
  const [access, setAccess] = useState<{
    userId: string;
    capabilities: SupportCapabilities;
  } | null>(null);
  const known = !!userId && access?.userId === userId;
  useEffect(() => setAccess(null), [userId]);
  // A failed check is repeated when the screen or the app comes back to the front.
  useFocusEffect(
    useCallback(() => {
      if (!userId || known) return;
      let active = true;
      const check = () => {
        void getAccessToken()
          .then((token) => (token ? supportApi.capabilities(token) : null))
          .then((c) => {
            if (active && c) setAccess({ userId, capabilities: c });
          })
          .catch(() => undefined);
      };
      check();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') check();
      });
      return () => {
        active = false;
        subscription.remove();
      };
    }, [userId, known, getAccessToken]),
  );
  // アカウント切り替え直後は、以前のアカウントの権限を返さない。
  return known && access
    ? { ...access.capabilities, known: true }
    : UNKNOWN;
}
