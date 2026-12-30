import type { GameState, PlayState } from '../types/game.types';
import { asSeatId } from '../types/identity.types';
import { canShowAgari } from './agari-visibility';

const seat = asSeatId('seat-1');
const play: PlayState = {
  currentField: null,
  negriCard: null,
  neguri: {},
  fields: [],
  openDeclared: false,
  openDeclarerSeatId: null,
};
const field = {
  cards: ['5♣'],
  playedBySeatIds: [seat],
  baseCard: '5♣',
  dealerSeatId: seat,
  isComplete: false,
};
const show = (
  changes: Partial<PlayState> = {},
  gamePhase: GameState['gamePhase'] = 'play',
) => canShowAgari({ gamePhase, playState: { ...play, ...changes } });

describe('canShowAgari', () => {
  it('shows the Agari until the play begins', () => {
    expect(show()).toBe(true);
    expect(show({ currentField: { ...field, cards: [] } })).toBe(true);
  });

  it.each<[string, Partial<PlayState>]>([
    ['a Negri', { negriCard: '5♣' }],
    ['an open', { openDeclared: true }],
    ['a played card', { currentField: field }],
    [
      'a completed field',
      {
        fields: [
          {
            cards: ['5♣'],
            winnerSeatId: seat,
            winnerTeam: 0,
            dealerSeatId: seat,
          },
        ],
      },
    ],
  ])('hides it after %s', (_, changes) => {
    expect(show(changes)).toBe(false);
  });

  it('hides it outside the play phase', () => {
    expect(show({}, 'round-end')).toBe(false);
  });
});
