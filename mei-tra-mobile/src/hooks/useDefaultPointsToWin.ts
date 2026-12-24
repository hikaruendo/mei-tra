import AsyncStorage from '@react-native-async-storage/async-storage';
import { defaultPointsToWin } from '@meitra/game-client/room-preferences';
import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/context/AuthContext';
import { t } from '@/i18n';
import { updateProfile } from '@/lib/profile-api';

const storageKey = (userId: string) => `default-points-to-win:${userId}`;

/**
 * The victory points a new room starts with. The server refuses this preference from guests,
 * so theirs stays on the device; it still applies after they register, until they save another.
 */
export function useDefaultPointsToWin() {
  const { user, getAccessToken, refreshProfile } = useAuth();
  const userId = user?.id;
  const [onDevice, setOnDevice] = useState<{ userId: string; points: number } | null>(null);

  useEffect(() => {
    let active = true;
    if (userId) {
      void AsyncStorage.getItem(storageKey(userId))
        .then((value) => {
          // A value saved while this read was under way is newer.
          if (active && value !== null) {
            setOnDevice((current) => current?.userId === userId ? current : { userId, points: Number(value) });
          }
        })
        .catch(() => undefined);
    }
    return () => { active = false; };
  }, [userId]);

  const save = useCallback(async (points: number) => {
    if (!user) return;
    if (user.isAnonymous) {
      await AsyncStorage.setItem(storageKey(user.id), String(points));
      setOnDevice({ userId: user.id, points });
      return;
    }
    const token = await getAccessToken();
    if (!token) throw new Error(t('settings.authExpired'));
    await refreshProfile(await updateProfile(user.id, token, { preferences: { defaultPointsToWin: points } }));
  }, [getAccessToken, refreshProfile, user]);

  const inProfile = user?.isAnonymous ? undefined : user?.profile?.defaultPointsToWin;
  const local = onDevice && onDevice.userId === userId ? onDevice.points : undefined;
  return { points: defaultPointsToWin(inProfile ?? local), save };
}
