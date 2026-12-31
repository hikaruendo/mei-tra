import { useSyncExternalStore } from 'react';

const revisions = new Map<string, number>();
const listeners = new Set<() => void>();

/** Another device or player changed this profile: whoever shows it reads it again. */
export function bumpProfileRevision(userId: string): void {
  revisions.set(userId, (revisions.get(userId) ?? 0) + 1);
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function useProfileRevision(userId: string | null | undefined): number {
  return useSyncExternalStore(
    subscribe,
    () => (userId ? revisions.get(userId) ?? 0 : 0),
    () => 0,
  );
}
