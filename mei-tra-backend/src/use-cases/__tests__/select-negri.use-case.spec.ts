import { asSeatId } from '../../types/identity.types';
import { createGame } from './chombo-game.fixture';

describe('SelectNegriUseCase', () => {
  it('sends the Negri to its owner and only a hidden one to the room', async () => {
    const fixture = await createGame(['6♥', 'A♠']);
    const { blowState } = fixture.game.getState();
    blowState.declarations = [blowState.currentHighestDeclaration!];
    try {
      const result = await fixture.negri.execute({
        roomId: 'room-1',
        actorId: 'winner',
        card: '6♥',
      });

      const negriSeatId = asSeatId('winner');
      expect(
        result.events?.find((event) => event.event === 'play-setup-complete'),
      ).toEqual({
        scope: 'room',
        roomId: 'room-1',
        event: 'play-setup-complete',
        payload: {
          negriCard: 'hidden',
          negriSeatId,
          startingSeatId: negriSeatId,
        },
        ownCopy: {
          userId: 'winner',
          payload: {
            negriCard: '6♥',
            negriSeatId,
            startingSeatId: negriSeatId,
          },
        },
      });
    } finally {
      await fixture.module.close();
    }
  });
});
