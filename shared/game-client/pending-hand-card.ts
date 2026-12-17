/**
 * A card the player sends to the field or to Negri leaves the hand on screen
 * right away, instead of sitting in its slot until the server answers.
 *
 * The client clears it once the server's hand no longer holds the card, or
 * when the server refuses with an error message. This timeout covers an
 * action the server answers with neither, so the card cannot stay hidden.
 */
export const PENDING_HAND_CARD_TIMEOUT_MS = 5000;

/** The hand to show while `pendingCard` waits for the server. */
export function withoutPendingHandCard<Card extends string>(
  hand: readonly Card[],
  pendingCard: string | null,
): Card[] {
  return pendingCard
    ? hand.filter((card) => card !== pendingCard)
    : [...hand];
}

interface ShownField {
  cards: readonly string[];
  playedBySeatIds: readonly string[];
  isComplete: boolean;
}

/**
 * The cards to draw on the field while the player's own card waits for the
 * server, so the card lands there at once instead of after the round trip.
 * A completed field is the previous trick, so the card starts a new one.
 */
export function withPendingFieldCard(
  field: ShownField | null,
  pendingCard: string | null,
  seatId: string | null,
): { cards: string[]; playedBySeatIds: string[] } {
  const shown = {
    cards: [...(field?.cards ?? [])],
    playedBySeatIds: [...(field?.playedBySeatIds ?? [])],
  };
  if (!pendingCard || !seatId || shown.cards.includes(pendingCard)) return shown;
  const open = field?.isComplete ? null : shown;
  if (open?.playedBySeatIds.includes(seatId)) return shown;
  return {
    cards: [...(open?.cards ?? []), pendingCard],
    playedBySeatIds: [...(open?.playedBySeatIds ?? []), seatId],
  };
}
