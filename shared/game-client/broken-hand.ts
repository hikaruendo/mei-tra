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
