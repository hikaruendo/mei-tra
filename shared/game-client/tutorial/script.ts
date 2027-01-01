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
  you: ['JOKER', 'J♠', 'A♠', 'K♠', '6♠', 'K♥', '5♥', '7♦', '6♣', '7♣'],
  right: ['9♠', '10♠', 'J♥', 'Q♥', 'J♦', 'Q♦', 'K♦', '9♣', '10♣', 'Q♣'],
  partner: ['5♠', 'J♣', 'A♥', '6♥', '7♥', '6♦', '8♦', '10♦', '8♣', '5♣'],
  left: ['7♠', '8♠', '8♥', '9♥', '10♥', 'A♦', '5♦', '9♦', 'A♣', 'K♣'],
};

export const TUTORIAL_AGARI = 'Q♠';
export const TUTORIAL_BLOW_FIRST_SEAT: TutorialSeat = 'right';
export const TUTORIAL_POINTS_TO_WIN = 17;

export type TutorialEvent =
  /** Shows the blow panel. Until then the table has no turn, so the panel does not cover the seats. */
  | { type: 'startBlow' }
  | { type: 'pass'; seat: TutorialSeat }
  | { type: 'declare'; seat: TutorialSeat; trump: TutorialTrump; pairs: number }
  /** Ends the blow: the highest declarer takes the agari and leads. */
  | { type: 'startPlay' }
  | { type: 'negri'; card: string }
  | { type: 'play'; seat: TutorialSeat; card: string }
  /** Whoever leads the JOKER then names the field's base suit. */
  | { type: 'baseSuit'; suit: string }
  /** The winner is written out here; the backend spec checks it. */
  | { type: 'collect'; winner: TutorialSeat }
  | { type: 'roundEnd'; points: number };

export type TutorialAction =
  | { type: 'declare'; trump: TutorialTrump; pairs: number }
  | { type: 'pass' }
  | { type: 'negri'; card: string }
  | { type: 'play'; card: string }
  | { type: 'baseSuit'; suit: string }
  | { type: 'confirmRound' };

export type TutorialTarget =
  | { kind: 'hand' }
  | { kind: 'card'; card: string }
  | { kind: 'seat'; seat: TutorialSeat }
  | { kind: 'blow' }
  | { kind: 'field' }
  /** The buttons that name the base suit after a leading JOKER. */
  | { kind: 'baseSuit' }
  /** Where the Negri goes, under the player's own seat. */
  | { kind: 'negri' }
  | { kind: 'score' }
  /** How many tricks each team has taken. The web shows it on the seats, mobile above the table. */
  | { kind: 'takenCount' }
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

/** Sections of the tutorial shown on the seek bar, each named by the step it starts at. */
export const TUTORIAL_CHAPTERS = [
  { id: 'basics', firstStep: 'welcome' },
  { id: 'blow', firstStep: 'blowIntro' },
  { id: 'play', firstStep: 'leadIntro' },
  { id: 'scoring', firstStep: 'roundEnd' },
] as const;

export type TutorialChapterId = (typeof TUTORIAL_CHAPTERS)[number]['id'];

const play = (seat: TutorialSeat, card: string): TutorialEvent => ({ type: 'play', seat, card });
const collect = (winner: TutorialSeat): TutorialEvent => ({ type: 'collect', winner });

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  { id: 'welcome' },
  { id: 'teams', target: { kind: 'seat', seat: 'partner' } },
  { id: 'opponents', target: { kind: 'seat', seat: 'left' } },
  { id: 'goal', target: { kind: 'field' } },
  { id: 'hand', target: { kind: 'hand' } },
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
  { id: 'strength', target: { kind: 'card', card: 'JOKER' } },
  { id: 'negriIntro', target: { kind: 'negri' } },
  {
    id: 'negri',
    expect: { type: 'negri', card: '7♦' },
    target: { kind: 'card', card: '7♦' },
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
    autoplay: [play('right', '9♠'), play('partner', '5♠'), play('left', '8♠')],
    target: { kind: 'field' },
  },
  {
    id: 'takenCount',
    enter: [collect('you')],
    target: { kind: 'takenCount' },
  },
  {
    id: 'playLowSpade',
    expect: { type: 'play', card: '6♠' },
    target: { kind: 'card', card: '6♠' },
  },
  {
    id: 'subJack',
    autoplay: [play('right', '10♠'), play('partner', 'J♣'), play('left', '7♠')],
    target: { kind: 'field' },
  },
  {
    id: 'diamondLed',
    enter: [collect('partner')],
    autoplay: [play('partner', '6♦'), play('left', 'A♦')],
    target: { kind: 'field' },
  },
  {
    id: 'ruff',
    expect: { type: 'play', card: 'Q♠' },
    target: { kind: 'card', card: 'Q♠' },
  },
  {
    id: 'ruffResult',
    autoplay: [play('right', 'J♦')],
    target: { kind: 'field' },
  },
  {
    id: 'jokerRule',
    enter: [collect('you')],
    expect: { type: 'play', card: 'JOKER' },
    target: { kind: 'card', card: 'JOKER' },
  },
  {
    id: 'jokerBaseSuit',
    expect: { type: 'baseSuit', suit: '♥' },
    target: { kind: 'baseSuit' },
  },
  {
    id: 'jokerResult',
    autoplay: [play('right', 'J♥'), play('partner', '6♥'), play('left', '8♥')],
    target: { kind: 'field' },
  },
  {
    id: 'fastForward',
    enter: [collect('you')],
  },
  {
    id: 'roundEnd',
    autoplay: [
      play('you', '5♥'),
      play('right', 'Q♥'),
      play('partner', 'A♥'),
      play('left', '9♥'),
      collect('partner'),
      play('partner', '7♥'),
      play('left', '10♥'),
      play('you', 'K♥'),
      play('right', 'Q♦'),
      collect('you'),
      play('you', '6♣'),
      play('right', '9♣'),
      play('partner', '8♣'),
      play('left', 'A♣'),
      collect('left'),
      play('left', '9♦'),
      play('you', 'K♠'),
      play('right', 'K♦'),
      play('partner', '8♦'),
      collect('you'),
      play('you', '7♣'),
      play('right', '10♣'),
      play('partner', '5♣'),
      play('left', 'K♣'),
      collect('left'),
      play('left', '5♦'),
      play('you', 'A♠'),
      play('right', 'Q♣'),
      play('partner', '10♦'),
      collect('you'),
      { type: 'roundEnd', points: 2.5 },
    ],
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
