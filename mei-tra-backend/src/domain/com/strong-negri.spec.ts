import { CardService } from '../../services/card.service';
import type {
  DomainPlayer,
  GameState,
  TrumpType,
} from '../../types/game.types';
import { chooseStrongNegri } from './strong-negri';

const cards = new CardService();

const negri = (hand: string[], ruleChoice: string, trump: TrumpType): string =>
  chooseStrongNegri(
    { blowState: { currentTrump: trump } } as GameState,
    { hand } as DomainPlayer,
    { chooseNegriCard: () => ruleChoice },
    cards,
  );

describe('chooseStrongNegri', () => {
  it('sets aside a Jack outside the trump suit before Q, K and A', () => {
    const hand = ['JOKER', 'Q♦', 'K♦', '9♣', 'Q♣', 'K♣', 'J♥', 'A♥'];
    expect(negri(hand, 'Q♦', 'club')).toBe('J♥');
  });

  it('keeps both trump Jacks', () => {
    const hand = ['J♣', 'J♠', 'Q♦', 'A♥'];
    expect(negri(hand, 'Q♦', 'club')).toBe('Q♦');
  });

  it('keeps the rule choice when it is weaker than the Jack', () => {
    expect(negri(['J♥', '5♦', 'A♥'], '5♦', 'club')).toBe('5♦');
  });

  it('treats every Jack as a plain card in ノートラ, and never picks the Joker', () => {
    expect(negri(['JOKER', 'J♣', 'A♣', 'K♦'], 'K♦', 'tra')).toBe('J♣');
    expect(negri(['JOKER', 'A♣'], 'A♣', 'tra')).toBe('A♣');
  });
});
