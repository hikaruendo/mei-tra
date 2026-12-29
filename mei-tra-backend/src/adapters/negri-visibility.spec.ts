import { asSeatId } from '../types/identity.types';
import { HIDDEN_NEGRI_CARD, negriViewForSeat } from './negri-visibility';

describe('negriViewForSeat', () => {
  const owner = asSeatId('owner');
  const negri = { negriCard: '6♥', negriSeatId: owner };

  it('shows the card to the seat that set it aside', () => {
    expect(negriViewForSeat(negri, owner)).toEqual(negri);
  });

  it.each([asSeatId('other'), null])(
    'tells %s only that a Negri is set aside',
    (viewer) => {
      expect(negriViewForSeat(negri, viewer)).toEqual({
        negriCard: HIDDEN_NEGRI_CARD,
        negriSeatId: owner,
      });
    },
  );

  it.each([null, { negriCard: null, negriSeatId: null }])(
    'stays empty before the Negri is set aside',
    (empty) => {
      expect(negriViewForSeat(empty, owner)).toEqual({
        negriCard: null,
        negriSeatId: null,
      });
    },
  );
});
