import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';

import { useGame } from '@/context/GameContext';

/**
 * Opens the room this player is in (created, joined, watched, or a seat the
 * server restored), as the web room list does. Only while focused, so a copy
 * of the screen left under the room in the stack does not push again.
 */
export function useOpenActiveRoom(): string | null {
  const router = useRouter();
  const { currentRoom, game } = useGame();
  const activeRoomId = currentRoom?.id ?? game?.roomId ?? null;
  useFocusEffect(
    useCallback(() => {
      if (activeRoomId) router.push('/room/current');
    }, [activeRoomId, router]),
  );
  return activeRoomId;
}
