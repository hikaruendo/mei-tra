const placedIn = new Set<string>();

const keyFor = (matchId: string, seatId: string) => `${matchId}:${seatId}`;

/**
 * Whether this seat has already placed a Negri in this match. The guide to the
 * Negri frame is only for the first one. Kept in memory, so restarting the app
 * mid-match shows the guide once more.
 */
export const hasPlacedNegriInMatch = (
  matchId: string | null | undefined,
  seatId: string | null,
): boolean => matchId != null && seatId != null && placedIn.has(keyFor(matchId, seatId));

export const rememberNegriInMatch = (
  matchId: string | null | undefined,
  seatId: string | null,
): void => {
  if (matchId != null && seatId != null) placedIn.add(keyFor(matchId, seatId));
};
