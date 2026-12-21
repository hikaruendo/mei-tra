// The backend spec replays this file through the server's card rules, so it
// imports nothing that the backend cannot resolve.

export type TutorialSeat = 'you' | 'right' | 'partner' | 'left';
export type TutorialTrump = 'tra' | 'herz' | 'daiya' | 'club' | 'zuppe';

/** Seat order on the table. Play and the blow both move to the next seat. */
export const TUTORIAL_SEATS: readonly TutorialSeat[] = [
  'you',
  'right',
  'partner',
  'left',
];

export const TUTORIAL_TEAMS: Record<TutorialSeat, 0 | 1> = {
  you: 0,
  right: 1,
  partner: 0,
  left: 1,
};

export const TUTORIAL_HANDS: Record<TutorialSeat, readonly string[]> = {
  you: ['JOKER', 'J♠', 'J♣', 'A♠', 'K♠', '10♠', 'A♥', '5♥', '7♦', '6♣'],
  right: ['5♠', '9♠', '9♥', 'J♥', '8♣', '9♣', 'Q♣', '9♦', '10♦', 'K♦'],
  partner: ['7♠', 'K♥', 'Q♥', '10♥', '6♦', 'J♦', '8♦', '5♣', '7♣', 'K♣'],
  left: ['6♠', '8♠', '6♥', '7♥', '8♥', 'Q♦', 'A♦', '5♦', 'A♣', '10♣'],
};

export const TUTORIAL_AGARI = 'Q♠';
export const TUTORIAL_BLOW_FIRST_SEAT: TutorialSeat = 'right';
export const TUTORIAL_POINTS_TO_WIN = 10;

export type TutorialEvent =
  /** Shows the blow panel. Until then the table has no turn, so the panel does not cover the seats. */
  | { type: 'startBlow' }
  | { type: 'pass'; seat: TutorialSeat }
  | { type: 'declare'; seat: TutorialSeat; trump: TutorialTrump; pairs: number }
  /** Ends the blow: the highest declarer takes the agari and leads. */
  | { type: 'startPlay' }
  | { type: 'negri'; card: string }
  /** baseSuit is chosen by whoever leads the JOKER. */
  | { type: 'play'; seat: TutorialSeat; card: string; baseSuit?: string }
  /** The winner is written out here; the backend spec checks it. */
  | { type: 'collect'; winner: TutorialSeat }
  | { type: 'roundEnd'; points: number };

export type TutorialAction =
  | { type: 'declare'; trump: TutorialTrump; pairs: number }
  | { type: 'pass' }
  | { type: 'negri'; card: string }
  | { type: 'play'; card: string }
  | { type: 'confirmRound' };

export type TutorialTarget =
  | { kind: 'hand' }
  | { kind: 'card'; card: string }
  | { kind: 'seat'; seat: TutorialSeat }
  | { kind: 'blow' }
  | { kind: 'field' }
  | { kind: 'score' }
  | { kind: 'settlement' };

export interface TutorialStep {
  /** Key of the step's text in the copy files. */
  id: string;
  /** Applied as soon as the step opens. */
  enter?: TutorialEvent[];
  /** Applied one at a time after the step opens, for COM moves. */
  autoplay?: TutorialEvent[];
  /** The step waits for this action instead of a Next button. */
  expect?: TutorialAction;
  target?: TutorialTarget;
}

const play = (seat: TutorialSeat, card: string, baseSuit?: string): TutorialEvent =>
  baseSuit ? { type: 'play', seat, card, baseSuit } : { type: 'play', seat, card };
const collect = (winner: TutorialSeat): TutorialEvent => ({ type: 'collect', winner });

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  { id: 'welcome' },
  { id: 'teams', target: { kind: 'seat', seat: 'partner' } },
  { id: 'opponents', target: { kind: 'seat', seat: 'left' } },
  { id: 'goal', target: { kind: 'field' } },
  { id: 'hand', target: { kind: 'hand' } },
  { id: 'strength', target: { kind: 'card', card: 'JOKER' } },
  {
    id: 'blowIntro',
    enter: [{ type: 'startBlow' }],
    target: { kind: 'blow' },
  },
  { id: 'blowRule', target: { kind: 'blow' } },
  { id: 'trumpOrder', target: { kind: 'blow' } },
  {
    id: 'rightDeclares',
    enter: [{ type: 'declare', seat: 'right', trump: 'daiya', pairs: 6 }],
    target: { kind: 'blow' },
  },
  {
    id: 'partnerPasses',
    enter: [{ type: 'pass', seat: 'partner' }],
    target: { kind: 'blow' },
  },
  {
    id: 'leftDeclares',
    enter: [{ type: 'declare', seat: 'left', trump: 'herz', pairs: 6 }],
    target: { kind: 'blow' },
  },
  { id: 'yourBlowHand', target: { kind: 'hand' } },
  {
    id: 'declare',
    expect: { type: 'declare', trump: 'zuppe', pairs: 7 },
    target: { kind: 'blow' },
  },
  {
    id: 'blowWon',
    enter: [{ type: 'startPlay' }],
    target: { kind: 'seat', seat: 'you' },
  },
  { id: 'negriIntro', target: { kind: 'hand' } },
  {
    id: 'negri',
    expect: { type: 'negri', card: '6♣' },
    target: { kind: 'card', card: '6♣' },
  },
  { id: 'leadIntro', target: { kind: 'field' } },
  { id: 'followRule', target: { kind: 'field' } },
  {
    id: 'playMainJack',
    expect: { type: 'play', card: 'J♠' },
    target: { kind: 'card', card: 'J♠' },
  },
  {
    id: 'field1Result',
    autoplay: [play('right', '5♠'), play('partner', '7♠'), play('left', '6♠')],
    target: { kind: 'field' },
  },
  {
    id: 'takenCount',
    enter: [collect('you')],
    target: { kind: 'seat', seat: 'you' },
  },
  {
    id: 'playLowHeart',
    expect: { type: 'play', card: '5♥' },
    target: { kind: 'card', card: '5♥' },
  },
  {
    id: 'partnerTakes',
    autoplay: [play('right', '9♥'), play('partner', 'K♥'), play('left', '6♥')],
    target: { kind: 'field' },
  },
  {
    id: 'diamondLed',
    enter: [collect('partner')],
    autoplay: [play('partner', '6♦'), play('left', 'A♦')],
    target: { kind: 'field' },
  },
  {
    id: 'followDiamond',
    expect: { type: 'play', card: '7♦' },
    target: { kind: 'card', card: '7♦' },
  },
  {
    id: 'opponentTakes',
    autoplay: [play('right', '9♦')],
    target: { kind: 'field' },
  },
  {
    id: 'clubLed',
    enter: [collect('left')],
    autoplay: [play('left', 'A♣')],
    target: { kind: 'field' },
  },
  { id: 'subJack', target: { kind: 'card', card: 'J♣' } },
  {
    id: 'ruff',
    expect: { type: 'play', card: '10♠' },
    target: { kind: 'card', card: '10♠' },
  },
  {
    id: 'ruffResult',
    autoplay: [play('right', '8♣'), play('partner', '5♣')],
    target: { kind: 'field' },
  },
  {
    id: 'progress',
    enter: [collect('you')],
    target: { kind: 'seat', seat: 'you' },
  },
  { id: 'fastForward' },
  {
    id: 'remainingFields',
    autoplay: [
      play('you', 'A♠'),
      play('right', '9♠'),
      play('partner', '8♦'),
      play('left', '8♠'),
      collect('you'),
      play('you', 'A♥'),
      play('right', 'J♥'),
      play('partner', '10♥'),
      play('left', '7♥'),
      collect('you'),
      play('you', 'K♠'),
      play('right', '9♣'),
      play('partner', '7♣'),
      play('left', '5♦'),
      collect('you'),
      play('you', 'Q♠'),
      play('right', '10♦'),
      play('partner', 'J♦'),
      play('left', '8♥'),
      collect('you'),
      play('you', 'JOKER', '♥'),
      play('right', 'K♦'),
      play('partner', 'Q♥'),
      play('left', 'Q♦'),
      collect('you'),
      play('you', 'J♣'),
      play('right', 'Q♣'),
      play('partner', 'K♣'),
      play('left', '10♣'),
      collect('you'),
    ],
    target: { kind: 'field' },
  },
  {
    id: 'roundEnd',
    enter: [{ type: 'roundEnd', points: 3 }],
    target: { kind: 'settlement' },
  },
  { id: 'scoringRule', target: { kind: 'settlement' } },
  { id: 'scoringExample', target: { kind: 'settlement' } },
  { id: 'scoringFail', target: { kind: 'settlement' } },
  { id: 'scoreboard', target: { kind: 'score' } },
  { id: 'moreRules' },
  {
    id: 'closeResult',
    expect: { type: 'confirmRound' },
    target: { kind: 'settlement' },
  },
];
