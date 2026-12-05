'use client';

import { useEffect, useState } from 'react';
import type { PublicPlayerProfileDto } from '@contracts/profile';
import { loadPublicPlayerProfile } from '@meitra/api-client/public-player-profile';
import { ProfileApiError } from '@meitra/api-client/profile';
import { publicPlayerProfileApi } from '@/lib/api/public-player-profile';

export function usePublicPlayerProfile(userId: string, viewerId: string | undefined, getAccessToken: () => Promise<string | null>) {
  const [state, setState] = useState<{ key: string; profile: PublicPlayerProfileDto | null; loading: boolean; error: 'notFound' | 'error' | null }>({ key: '', profile: null, loading: true, error: null });
  const key = `${viewerId}:${userId}`;
  useEffect(() => {
    if (!viewerId) return;
    setState({ key, profile: null, loading: true, error: null });
    return loadPublicPlayerProfile({
      client: publicPlayerProfileApi, userId, getAccessToken,
      onLoaded: (profile) => setState({ key, profile, loading: false, error: null }),
      onFailed: (error) => setState({ key, profile: null, loading: false, error: error instanceof ProfileApiError && error.status === 404 ? 'notFound' : 'error' }),
    });
  }, [userId, viewerId, key, getAccessToken]);
  return state.key === key ? state : { profile: null, loading: true, error: null };
}
