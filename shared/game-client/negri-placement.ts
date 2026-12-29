// SelectNegriUseCase closes the pro-mode Negri window once the round's fields
// are all played.
const PRO_NEGRI_MAX_FIELDS = 10;

interface ProNegriWindow {
  gameMode: string | null | undefined;
  gamePhase: string | null;
  /** The viewer plays this seat, rather than watching it. */
  isOwnSeat: boolean;
  isDeclarationWinner: boolean;
  negriCard: string | null | undefined;
  completedFieldCount: number;
}

/** Pro mode sets no turn for the Negri: the bid winner may place it at any point. */
export const canPlaceNegriInPro = ({
  gameMode,
  gamePhase,
  isOwnSeat,
  isDeclarationWinner,
  negriCard,
  completedFieldCount,
}: ProNegriWindow): boolean =>
  gameMode === 'pro' &&
  gamePhase === 'play' &&
  isOwnSeat &&
  isDeclarationWinner &&
  !negriCard &&
  completedFieldCount < PRO_NEGRI_MAX_FIELDS;

/**
 * Whether to point the bid winner at the empty Negri frame. Every round starts
 * with the guide, and the first card played ends it; the frame itself stays. A
 * hand with four jacks has to be shown for a redeal, and placing the Negri from
 * it is a chombo, so the guide must not ask for that.
 */
export const showsNegriGuide = ({
  canPlaceNegri,
  mustRevealFourJacks,
  completedFieldCount,
  fieldCardCount,
}: {
  canPlaceNegri: boolean;
  mustRevealFourJacks: boolean;
  completedFieldCount: number;
  fieldCardCount: number;
}): boolean =>
  canPlaceNegri &&
  !mustRevealFourJacks &&
  completedFieldCount === 0 &&
  fieldCardCount === 0;
