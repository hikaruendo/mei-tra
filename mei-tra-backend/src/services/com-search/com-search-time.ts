export const DEFAULT_SEARCH_TIME_MS = 250;
const MAX_SEARCH_TIME_MS = 1_200;

/**
 * The search time set by COM_SEARCH_TIME_MS. A value over 1200 counts as 1200,
 * so a search fits in the 1.5 seconds a COM waits before it moves.
 */
function configuredSearchTimeMs(): number {
  const value = Number(process.env.COM_SEARCH_TIME_MS);
  if (!(value > 0)) return DEFAULT_SEARCH_TIME_MS;
  return Math.min(value, MAX_SEARCH_TIME_MS);
}

/**
 * How long to search for a seat holding this many cards. With 6 cards or more
 * one deal is slow to score, so those hands get the whole time. With 5 cards
 * the search usually reaches its limit of 200 deals early, and with fewer the
 * default time is enough.
 */
export function searchTimeMsFor(handCount: number): number {
  const full = configuredSearchTimeMs();
  if (handCount >= 6) return full;
  const reduced = handCount === 5 ? full / 2 : DEFAULT_SEARCH_TIME_MS;
  return Math.min(full, Math.max(DEFAULT_SEARCH_TIME_MS, reduced));
}
