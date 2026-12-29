interface FourJackWindow {
  gamePhase: string | null;
  hasRequiredBroken: boolean | undefined;
  isDeclarationWinner: boolean;
  negriCard: string | null | undefined;
  completedFieldCount: number;
  fieldCardCount: number;
}

/**
 * The agari gave the declaration winner a fourth jack: the redeal can still be
 * called until the negri is set or a card is played. Mirrors the server's
 * canRevealFourJacksAfterAgari.
 */
export const canCallFourJacksAfterAgari = ({
  gamePhase,
  hasRequiredBroken,
  isDeclarationWinner,
  negriCard,
  completedFieldCount,
  fieldCardCount,
}: FourJackWindow): boolean =>
  gamePhase === 'play' &&
  Boolean(hasRequiredBroken) &&
  isDeclarationWinner &&
  !negriCard &&
  completedFieldCount === 0 &&
  fieldCardCount === 0;

/**
 * How long a revealed hand counts as waiting for its redeal. The server redeals
 * after about five seconds and drops a reveal it could not finish after ten, so
 * past this the reveal has to be offered again.
 */
export const BROKEN_HAND_REDEAL_WAIT_MS = 10_000;
