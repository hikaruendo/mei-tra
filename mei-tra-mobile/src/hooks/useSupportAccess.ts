import { useEffect, useState } from 'react';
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
  useEffect(() => {
    let active = true;
    setAccess(null);
    if (userId)
      void getAccessToken()
        .then((token) => (token ? supportApi.capabilities(token) : null))
        .then((c) => {
          if (active && c) setAccess({ userId, capabilities: c });
        })
        .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [userId, getAccessToken]);
  // アカウント切り替え直後は、以前のアカウントの権限を返さない。
  return userId && access?.userId === userId
    ? { ...access.capabilities, known: true }
    : UNKNOWN;
}
