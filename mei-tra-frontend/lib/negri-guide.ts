const KEY_PREFIX = 'negriPlaced:';

/**
 * Whether this seat has already placed a Negri in this match. The guide to the
 * Negri frame is only for the first one; sessionStorage carries that over a
 * reload. Without a match (the tutorial) every Negri counts as the first.
 */
export const hasPlacedNegriInMatch = (matchId: string | null, seatId: string): boolean => {
  if (!matchId || typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(`${KEY_PREFIX}${matchId}:${seatId}`) !== null;
  } catch {
    return false;
  }
};

export const rememberNegriInMatch = (matchId: string | null, seatId: string): void => {
  if (!matchId) return;
  try {
    window.sessionStorage.setItem(`${KEY_PREFIX}${matchId}:${seatId}`, '1');
  } catch {
    // Storage can be blocked; the guide is then shown again.
  }
};
