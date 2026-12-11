import { asSeatId } from '@meitra/contracts/ids';
import { faceUpHandForSeat } from '@meitra/game-client/face-up-hand';

describe('faceUpHandForSeat', () => {
  const ownHand = ['A♠'];
  const spectatorHands = { [asSeatId('seat-2')]: ['K♥'] };

  it('shows a player only their own seat', () => {
    const view = { viewerSeatId: 'seat-1', isSpectator: false, ownHand, spectatorHands };

    expect(faceUpHandForSeat({ ...view, seatId: 'seat-1' })).toBe(ownHand);
    expect(faceUpHandForSeat({ ...view, seatId: 'seat-2' })).toBeUndefined();
  });

  it('shows a spectator the hand of the seat they look from', () => {
    const view = { viewerSeatId: null, isSpectator: true, ownHand: [], spectatorHands };

    expect(faceUpHandForSeat({ ...view, seatId: 'seat-2' })).toEqual(['K♥']);
    expect(faceUpHandForSeat({ ...view, seatId: null })).toBeUndefined();
  });
});
