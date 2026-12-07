import { useEffect, useState } from 'react';
import type { SupportCapabilities } from '@contracts/support';
import { useAuth } from '@/contexts/AuthContext';
import { supportApi } from '@/lib/api/support';

const UNAVAILABLE: SupportCapabilities = { available: false, operator: false };

export function useSupportAccess(): SupportCapabilities {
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
  // Clear the previous account's permission before effects or requests finish.
  return userId && access?.userId === userId
    ? access.capabilities
    : UNAVAILABLE;
}
