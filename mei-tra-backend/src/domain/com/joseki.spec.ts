import { CardService } from '../../services/card.service';
import type {
  CompletedField,
  DomainPlayer,
  GameState,
  Team,
  TrumpType,
} from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';
import { chooseJosekiLead, holdBackTrumps } from './joseki';

const cardService = new CardService();
const [north, east, south, west] = ['n', 'e', 's', 'w'].map(asSeatId);

/** North declared 6 pairs in `trumpType` (herz by default); `me` leads with `hand`. */
function lead(
  me: 'n' | 'e',
  hand: string[],
  fields: string[][] = [],
  trumpType: TrumpType = 'herz',
): { state: GameState; player: DomainPlayer } {
  const players: DomainPlayer[] = [north, east, south, west].map(
    (seatId, i) => ({
      seatId,
      name: seatId,
      team: (i % 2) as Team,
      hand: seatId === asSeatId(me) ? hand : [],
      isPasser: i !== 0,
    }),
  );
  const declaration = {
    seatId: north,
    team: 0 as Team,
    trumpType,
    numberOfPairs: 6,
    timestamp: 0,
  };
  const completed: CompletedField[] = fields.map((cards) => ({
    cards,
    winnerSeatId: north,
    winnerTeam: 0,
    dealerSeatId: north,
  }));
  const state = {
    players,
    blowState: {
      currentTrump: trumpType,
      currentHighestDeclaration: declaration,
      declarations: [declaration],
      actionHistory: [],
    },
    playState: {
      currentField: {
        cards: [],
        playedBySeatIds: [],
        baseCard: '',
        dealerSeatId: asSeatId(me),
        isComplete: false,
      },
      fields: completed,
    },
  } as unknown as GameState;
  return { state, player: players.find((p) => p.seatId === asSeatId(me))! };
}

function joseki(
  me: 'n' | 'e',
  hand: string[],
  fields?: string[][],
  trumpType?: TrumpType,
) {
  const { state, player } = lead(me, hand, fields, trumpType);
  return chooseJosekiLead(state, player, hand, cardService, 'normal');
}

const SIDE = ['A♠', 'Q♠', 'K♣', '7♣', '9♣', '8♦'];
const TRUMP_LEADS = [
  ['A♥', '5♥', '6♥', '7♥'],
  ['K♥', '8♥', '9♥', '10♥'],
];

describe('chooseJosekiLead', () => {
  describe('キリ回し', () => {
    it('leads the strongest trump while the declaring team has led trumps fewer than twice', () => {
      expect(joseki('n', ['Q♥', 'J♥', '5♥', ...SIDE])).toBe('J♥');
      expect(
        joseki(
          'n',
          ['Q♥', '5♥', ...SIDE],
          [TRUMP_LEADS[0], ['5♠', '6♠', '7♠', '8♠']],
        ),
      ).toBe('Q♥');
    });

    it('stops after two trump leads', () => {
      expect(joseki('n', ['Q♥', '5♥', ...SIDE], TRUMP_LEADS)).not.toMatch(
        /♥/,
      );
    });

    it('stops once no trump is left outside its own hand', () => {
      const ruffs = [
        ['5♠', 'A♥', 'K♥', 'J♥'],
        ['6♠', '10♥', '9♥', '8♥'],
        ['7♠', '7♥', '6♥', 'J♦'],
      ];
      expect(
        joseki('n', ['Q♥', '5♥', 'A♣', 'Q♣', '8♦', '9♦'], ruffs),
      ).toBe('A♣');
    });

    it('stops when the only trump left out is the negri it set aside', () => {
      const { state, player } = lead(
        'n',
        ['Q♥', '5♥', 'A♣', 'Q♣', '8♦', '9♦'],
        [
          ['5♠', 'A♥', 'K♥', 'J♥'],
          ['6♠', '10♥', '9♥', '8♥'],
          ['7♠', '7♥', 'J♦', '8♠'],
        ],
      );
      state.playState!.negriCard = '6♥';
      state.playState!.negriSeatId = north;
      expect(
        chooseJosekiLead(state, player, player.hand, cardService, 'normal'),
      ).toBe('A♣');
      state.playState!.negriSeatId = east;
      expect(
        chooseJosekiLead(state, player, player.hand, cardService, 'normal'),
      ).toBe('Q♥');
    });

    it('is not for the defending team', () => {
      expect(joseki('e', ['Q♥', 'J♥', '5♥', ...SIDE])).not.toMatch(/♥/);
    });
  });

  describe('エースクイーン', () => {
    it('leads the A when holding the A and the Q but not the K', () => {
      expect(joseki('e', ['A♠', 'Q♠', '6♠', '8♦', '9♦', '10♦'])).toBe(
        'A♠',
      );
    });

    it('leads the Q once the A and the K are gone', () => {
      expect(
        joseki(
          'e',
          ['Q♠', '6♠', '8♦', '9♦', '10♦'],
          [['A♠', '5♠', 'K♠', '7♠']],
        ),
      ).toBe('Q♠');
    });

    it('does not lead the Q while the K is still out', () => {
      expect(
        joseki(
          'e',
          ['Q♠', '6♠', '8♦', '9♦', '10♦'],
          [['A♠', '5♠', '8♠', '7♠']],
        ),
      ).toBeNull();
    });

    it('is not for a suit that also holds the K', () => {
      expect(
        joseki('e', ['A♠', 'K♠', 'Q♠', '8♦', '9♦', '10♦']),
      ).toBeNull();
    });
  });

  describe('ローゴン', () => {
    it('leads the lowest card of a suit holding the K but not the A', () => {
      expect(joseki('e', ['K♣', '9♣', '7♣', '8♦', '10♦', 'J♦'])).toBe(
        '7♣',
      );
    });

    it('is not for a suit that also holds the A', () => {
      expect(
        joseki('e', ['A♣', 'K♣', '7♣', '8♦', '10♦', 'J♦']),
      ).toBeNull();
    });

    it('is not for a suit whose A was already played', () => {
      expect(
        joseki(
          'e',
          ['K♣', '9♣', '7♣', '8♦', '10♦', 'J♦'],
          [['A♣', '5♣', '6♣', '8♣']],
        ),
      ).toBeNull();
    });
  });

  describe('ノートラ', () => {
    const HAND = [
      '8♠',
      'K♠',
      'J♥',
      '9♣',
      '10♣',
      'Q♣',
      '7♦',
      'A♦',
      '10♥',
      'A♥',
    ];

    it('leaves the lead of the declaring team to the search', () => {
      expect(joseki('n', HAND, [], 'tra')).toBeNull();
    });

    it('leaves the defenders to ローゴン', () => {
      expect(joseki('e', HAND, [], 'tra')).toBe('8♠');
    });
  });

  it('leaves the lead to the search with three cards or fewer', () => {
    expect(joseki('e', ['A♠', 'Q♠', '8♦'])).toBeNull();
  });

  it('leaves the lead to the search when the declaring team needs every trick', () => {
    // Six pairs to make with six cards left, nothing taken yet and no trump to draw.
    expect(joseki('n', ['A♠', 'Q♠', '7♦', '8♦', '9♦', '10♦'])).toBeNull();
  });
});

describe('holdBackTrumps', () => {
  const SHOWED_OUT = [
    ['A♥', '5♥', '6♥', '7♥'],
    ['K♥', '5♠', '8♥', '6♠'],
  ];
  const HAND = ['Q♥', '9♥', 'A♣', '8♦'];
  const leads = (
    me: 'n' | 'e',
    hand: string[],
    fields: string[][],
    mode: 'normal' | 'pro' = 'normal',
  ) => {
    const { state, player } = lead(me, hand, fields);
    return holdBackTrumps(state, player, hand, cardService, mode);
  };

  it('leaves out the trumps once both opponents showed out of them', () => {
    expect(leads('n', HAND, SHOWED_OUT)).toEqual(['A♣', '8♦']);
  });

  it('counts the second trump Jack as a trump, and keeps the Joker', () => {
    expect(leads('n', ['J♦', 'JOKER', '8♦'], SHOWED_OUT)).toEqual([
      'JOKER',
      '8♦',
    ]);
  });

  it('keeps every card while an opponent may hold a trump', () => {
    expect(leads('n', HAND, [SHOWED_OUT[0]])).toEqual(HAND);
    expect(
      leads('n', HAND, [SHOWED_OUT[0], ['K♥', '5♠', '8♥', '10♥']]),
    ).toEqual(HAND);
  });

  it('keeps the trumps when there is no plain card to lead', () => {
    expect(leads('n', ['Q♥', '9♥'], SHOWED_OUT)).toEqual(['Q♥', '9♥']);
    expect(leads('n', ['Q♥', 'JOKER'], SHOWED_OUT)).toEqual(['Q♥', 'JOKER']);
  });

  it('does not take a missed follow as proof in pro mode', () => {
    expect(leads('n', HAND, SHOWED_OUT, 'pro')).toEqual(HAND);
  });
});
