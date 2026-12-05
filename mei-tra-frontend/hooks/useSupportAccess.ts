import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supportApi } from '@/lib/api/support';
export function useSupportAccess() {
  const { user, getAccessToken } = useAuth();
  const userId = user?.id;
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let active = true;
    setAvailable(false);
    if (userId)
      void getAccessToken()
        .then((token) => (token ? supportApi.capabilities(token) : null))
        .then((c) => {
          if (active) setAvailable(Boolean(c?.available));
        })
        .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [userId, getAccessToken]);
  return available;
}
