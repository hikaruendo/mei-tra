import type { Field } from '../types/game.types';
import type { SeatId } from '../types/identity.types';

/** Whether play is waiting for this seat to name the suit of the Joker it led. */
export function awaitsBaseSuitFrom(
  field: Field | null | undefined,
  seatId: SeatId,
): field is Field {
  return (
    field?.baseCard === 'JOKER' &&
    !field.baseSuit &&
    field.playedBySeatIds[0] === seatId
  );
}
