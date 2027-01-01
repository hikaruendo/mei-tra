import type {
  BlowDeclarationContract,
  TrumpType,
} from '@meitra/contracts/game';

export const BLOW_MIN_PAIRS = 6;
export const BLOW_MAX_PAIRS = 10;

export const BLOW_TRUMP_STRENGTHS: Record<TrumpType, number> = {
  tra: 5,
  herz: 4,
  daiya: 3,
  club: 2,
  zuppe: 1,
};

/** 弱い順。Webとモバイルの選択肢はこの順に並べる。 */
export const BLOW_TRUMP_ORDER = (
  Object.keys(BLOW_TRUMP_STRENGTHS) as TrumpType[]
).sort((a, b) => BLOW_TRUMP_STRENGTHS[a] - BLOW_TRUMP_STRENGTHS[b]);

export const BLOW_PAIR_OPTIONS = Array.from(
  { length: BLOW_MAX_PAIRS - BLOW_MIN_PAIRS + 1 },
  (_, index) => BLOW_MIN_PAIRS + index,
);

export const getTrumpStrength = (trump: TrumpType): number =>
  BLOW_TRUMP_STRENGTHS[trump] || 0;

export const isBlowDeclarationValid = (
  trump: TrumpType,
  pairs: number,
  currentHighest: BlowDeclarationContract | null,
): boolean => {
  if (pairs < BLOW_MIN_PAIRS || pairs > BLOW_MAX_PAIRS) {
    return false;
  }

  if (!currentHighest) {
    return true;
  }

  if (pairs > currentHighest.numberOfPairs) {
    return true;
  }

  if (pairs < currentHighest.numberOfPairs) {
    return false;
  }

  return getTrumpStrength(trump) > getTrumpStrength(currentHighest.trumpType);
};

export const getValidBlowPairValues = (
  currentHighest: BlowDeclarationContract | null,
  selectedTrump: TrumpType | null,
): number[] => {
  if (!currentHighest) {
    return [...BLOW_PAIR_OPTIONS];
  }

  const currentTrumpStrength = getTrumpStrength(currentHighest.trumpType);
  const selectedTrumpStrength = selectedTrump
    ? getTrumpStrength(selectedTrump)
    : 0;
  return BLOW_PAIR_OPTIONS.filter(
    (pair) =>
      pair > currentHighest.numberOfPairs ||
      (pair === currentHighest.numberOfPairs &&
        selectedTrumpStrength > currentTrumpStrength),
  );
};
