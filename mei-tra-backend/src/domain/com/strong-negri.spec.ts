import { CardService } from '../../services/card.service';
import { chooseStrongNegri } from './strong-negri';

const cards = new CardService();

describe('chooseStrongNegri', () => {
  it('sets aside a Jack outside the trump suit before Q, K and A', () => {
    const hand = ['JOKER', 'Q♦', 'K♦', '9♣', 'Q♣', 'K♣', 'J♥', 'A♥'];
    expect(chooseStrongNegri(hand, 'Q♦', 'club', cards)).toBe('J♥');
  });

  it('keeps both trump Jacks', () => {
    const hand = ['J♣', 'J♠', 'Q♦', 'A♥'];
    expect(chooseStrongNegri(hand, 'Q♦', 'club', cards)).toBe('Q♦');
  });

  it('keeps the rule choice when it is weaker than the Jack', () => {
    expect(chooseStrongNegri(['J♥', '5♦', 'A♥'], '5♦', 'club', cards)).toBe(
      '5♦',
    );
  });

  it('treats every Jack as a plain card in ノートラ, and never picks the Joker', () => {
    expect(
      chooseStrongNegri(['JOKER', 'J♣', 'A♣', 'K♦'], 'K♦', 'tra', cards),
    ).toBe('J♣');
    expect(chooseStrongNegri(['JOKER', 'A♣'], 'A♣', 'tra', cards)).toBe(
      'A♣',
    );
  });
});
