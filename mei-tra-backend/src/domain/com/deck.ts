const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

/** Every card in play: 5 through A in four suits, and the Joker. */
export const FULL_DECK: readonly string[] = [
  ...SUITS.flatMap((suit) => RANKS.map((rank) => `${rank}${suit}`)),
  'JOKER',
];
