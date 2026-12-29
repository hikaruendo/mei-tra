import { asSeatId, type SeatId } from '../types/identity.types';
import type { PlayState } from '../types/game.types';

/**
 * Sent instead of the card to everyone but the seat that set the Negri aside.
 * It is not null because clients draw the face-down card, and skip the Negri
 * prompt, whenever negriCard has a value.
 */
export const HIDDEN_NEGRI_CARD = 'hidden';

/** The Negri fields of a snapshot built for one seat. */
export function negriViewForSeat(
  negri: Partial<Pick<PlayState, 'negriCard' | 'negriSeatId'>> | null,
  viewerSeatId: SeatId | null,
): { negriCard: string | null; negriSeatId: SeatId | null } {
  const negriSeatId = negri?.negriSeatId ? asSeatId(negri.negriSeatId) : null;
  const negriCard = negri?.negriCard ?? null;
  return {
    negriCard:
      negriCard && (!viewerSeatId || negriSeatId !== viewerSeatId)
        ? HIDDEN_NEGRI_CARD
        : negriCard,
    negriSeatId,
  };
}
